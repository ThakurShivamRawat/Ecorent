package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.*;
import com.example.Ecorent.Model.Items;
import com.example.Ecorent.Model.Status.AadhaarStatus;
import com.example.Ecorent.Model.Status.ItemStatus;
import com.example.Ecorent.Model.Status.RentalStatus;
import com.example.Ecorent.Model.Status.UserAccountStatus;
import com.example.Ecorent.Model.Transaction;
import com.example.Ecorent.Model.Users;
import com.example.Ecorent.Repo.ItemRepo;
import com.example.Ecorent.Repo.TransactionRepo;
import com.example.Ecorent.Repo.UserRepo;
import jakarta.persistence.EntityNotFoundException;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor; // NEW
import org.jspecify.annotations.NullMarked;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor // Replaces all @Autowired fields
public class UserService implements UserDetailsService {

    private final DtoMapper mapper;
    private final UserRepo userRepo;
    private final ItemRepo itemRepo;
    private final TransactionRepo transactionRepo;
    private final PasswordEncoder passwordEncoder;

    // --- HELPER METHOD: Safely fetches the active, attached user ---
    private Users getAuthenticatedUser() {
        Users principal = (Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        return userRepo.findById(principal.getUserId())
                .orElseThrow(() -> new UsernameNotFoundException("Authenticated user not found in database"));
    }

    public UserCreateDTO createAccount(UserCreateDTO userCredential) {
        Users user = mapper.toEntity(userCredential);
        user.setUserPassword(passwordEncoder.encode(user.getUserPassword()));
        return mapper.toUserCreateDto(userRepo.save(user));
    }

    @Override
    public @NullMarked UserDetails loadUserByUsername(String identifier) throws UsernameNotFoundException {
        Users user;
        try {
            UUID uuid = UUID.fromString(identifier);
            user = userRepo.findById(uuid) // Updated to findById
                    .orElseThrow(() -> new UsernameNotFoundException("Admin ID not found: " + identifier));
        } catch (IllegalArgumentException e) {
            user = userRepo.findByPhoneNumber(identifier)
                    .orElseThrow(() -> new UsernameNotFoundException("User not found with phone: " + identifier));
        }
        if (user.getAccountStatus() == UserAccountStatus.DELETED) {
            throw new UsernameNotFoundException("This account has been deactivated.");
        }
        return user;
    }

    public Users loadUserById(UUID id) {
        return userRepo.findById(id) // Updated to findById
                .orElseThrow(() -> new UsernameNotFoundException("User not found with ID: " + id.toString()));
    }

    public ProfileInfoDTO userProfile() {
        return mapper.toProfileInfoDto(getAuthenticatedUser());
    }

    @Transactional
    public ProfileInfoDTO updateProfile(UserUpdateDTO updateDTO) {
        Users managedUser = getAuthenticatedUser();
        mapper.updateUserFromDto(updateDTO, managedUser);
        return mapper.toProfileInfoDto(userRepo.save(managedUser));
    }

    @Transactional
    public ProfileInfoDTO verifyAadhaarManual(AadhaarVerifyDTO aadhaarDTO) {
        Users managedUser = getAuthenticatedUser();
        managedUser.setUserAadhaar(aadhaarDTO.getUserAadhaar());
        managedUser.setVerificationStatus(AadhaarStatus.VERIFIED);
        return mapper.toProfileInfoDto(userRepo.save(managedUser));
    }

    @Transactional
    public void deactivateAccount() {
        // 1. Securely get the current user's ID from the JWT Context (No parameters needed!)
        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();

        Users user = userRepo.findById(currentUserId)
                .orElseThrow(() -> new EntityNotFoundException("User not found"));

        // 2. STRANDED ASSET FIX: Block hit-and-run account deactivations

        boolean hasBusyBorrowing = transactionRepo.findByUserUserId(currentUserId).stream()
                .anyMatch(t -> t.getRentalStatus() == RentalStatus.ACTIVE || t.getRentalStatus() == RentalStatus.APPROVED);

        boolean hasBusyOwning = transactionRepo.findByItemOwnerUserId(currentUserId).stream()
                .anyMatch(t -> t.getRentalStatus() == RentalStatus.ACTIVE || t.getRentalStatus() == RentalStatus.APPROVED);

        if (hasBusyBorrowing || hasBusyOwning) {
            throw new IllegalStateException("You cannot deactivate your account with active rentals in progress.");
        }

        // 3. CLEANUP: Hide their inventory so users don't try to rent from a deactivated account
        List<Items> userItems = itemRepo.findByOwnerUserId(currentUserId);
        for (Items item : userItems) {
            item.setStatus(ItemStatus.DELETED);
        }
        itemRepo.saveAll(userItems);

        // 4. CLEANUP: Reject all pending transactions where this user is the owner
        List<Transaction> pendingRequests = transactionRepo.findByItemOwnerUserId(currentUserId).stream()
                .filter(t -> t.getRentalStatus() == RentalStatus.PENDING_APPROVAL)
                .toList();
        for (Transaction t : pendingRequests) {
            t.setRentalStatus(RentalStatus.REJECTED);
        }
        transactionRepo.saveAll(pendingRequests);

        // 5. Finally, deactivate the user
        user.setAccountStatus(UserAccountStatus.DELETED);
        userRepo.save(user);
    }
}