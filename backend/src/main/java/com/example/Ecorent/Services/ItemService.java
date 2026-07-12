package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.*;
import com.example.Ecorent.Model.Category;
import com.example.Ecorent.Model.Items;
import com.example.Ecorent.Model.Status.AadhaarStatus;
import com.example.Ecorent.Model.Status.ItemStatus;
import com.example.Ecorent.Model.Status.RentalStatus;
import com.example.Ecorent.Model.Status.UserAccountStatus;
import com.example.Ecorent.Model.Transaction;
import com.example.Ecorent.Model.Users;
import com.example.Ecorent.Repo.CategoryRepo;
import com.example.Ecorent.Repo.ItemRepo;
import com.example.Ecorent.Repo.TransactionRepo;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.criteria.Predicate;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ItemService {

    private final ItemRepo itemRepo;
    private final CategoryRepo categoryRepo;
    private final TransactionRepo transactionRepo;
    private final DtoMapper mapper;

    private Users getAuthenticatedUserOrNull() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getPrincipal().equals("anonymousUser")) {
            return null;
        }
        return (Users) auth.getPrincipal();
    }

    private Users getAuthenticatedUser() {
        Users user = getAuthenticatedUserOrNull();
        if (user == null) {
            throw new AccessDeniedException("You must be logged in to perform this action.");
        }
        return user;
    }

    public ItemAddUpdateResponseDTO addItem(ItemAddUpdateDTO itemAddDTO){
        Users currentUser = getAuthenticatedUser();

        if (currentUser.getVerificationStatus() != AadhaarStatus.VERIFIED) {
            throw new IllegalStateException("Identity Verification Required: Please verify your Aadhaar in your profile settings before listing items.");
        }

        Items item = mapper.toItemEntity(itemAddDTO);
        item.setStatus(ItemStatus.AVAILABLE);

        Set<Category> categorySet = new HashSet<>(categoryRepo.findAllById(itemAddDTO.getCategorySet()));
        item.setCategorySet(categorySet);
        item.setOwner(currentUser);

        Items responseItem = itemRepo.save(item);
        return mapper.toItemAddResponseDto(responseItem);
    }

    public List<ItemDisplayResponseDTO> displayListOfItems(){
        Users currentUser = getAuthenticatedUser();
        List<Items> listOfItems = itemRepo.findByOwnerUserId(currentUser.getUserId());

        return listOfItems.stream()
                .filter(item -> item.getStatus() != ItemStatus.DELETED)
                .map(mapper::toItemDisplayResponseDTO)
                .collect(Collectors.toList());
    }

    public ItemDisplayResponseDTO displayItem(UUID itemId){
        Items item = itemRepo.findById(itemId)
                .orElseThrow(() -> new EntityNotFoundException("Item not found"));

        if (item.getStatus() == ItemStatus.DELETED) {
            throw new EntityNotFoundException("Item not found or has been removed.");
        }

        Users currentUser = getAuthenticatedUserOrNull();

        if (item.getStatus() == ItemStatus.NOTAVAILABLE) {
            if (currentUser == null) {
                throw new IllegalStateException("This item is currently unavailable.");
            }

            boolean isOwner = item.getOwner().getUserId().equals(currentUser.getUserId());
            boolean isCurrentBorrower = transactionRepo.findByUserUserId(currentUser.getUserId()).stream()
                    .anyMatch(t -> t.getItem().getItemId().equals(itemId) &&
                            (t.getRentalStatus() == RentalStatus.PENDING_APPROVAL ||
                                    t.getRentalStatus() == RentalStatus.APPROVED ||
                                    t.getRentalStatus() == RentalStatus.ACTIVE ||
                                    t.getRentalStatus() == RentalStatus.RETURNED));

            if (!isOwner && !isCurrentBorrower) {
                throw new IllegalStateException("This item is currently unavailable.");
            }
        }

        ItemDisplayResponseDTO responseDTO = mapper.toItemDisplayResponseDTO(item);

        if (currentUser != null) {
            if (item.getOwner().getUserId().equals(currentUser.getUserId())) {
                responseDTO.getOwner().setPhoneNumber(item.getOwner().getPhoneNumber());
            } else {
                boolean isAuthorizedBorrower = transactionRepo.findByUserUserId(currentUser.getUserId()).stream()
                        .anyMatch(t -> t.getItem().getItemId().equals(itemId) &&
                                (t.getRentalStatus() == RentalStatus.APPROVED ||
                                        t.getRentalStatus() == RentalStatus.ACTIVE ||
                                        t.getRentalStatus() == RentalStatus.RETURNED));

                if (isAuthorizedBorrower) {
                    responseDTO.getOwner().setPhoneNumber(item.getOwner().getPhoneNumber());
                }
            }
        }

        return responseDTO;
    }

    @Transactional
    public void deleteItem(UUID itemId) {
        Items item = itemRepo.findById(itemId)
                .orElseThrow(() -> new EntityNotFoundException("Item not found"));

        boolean hasActiveRentals = transactionRepo.findByItemOwnerUserId(item.getOwner().getUserId()).stream()
                .anyMatch(t -> t.getItem().getItemId().equals(itemId) &&
                        (t.getRentalStatus() == RentalStatus.ACTIVE || t.getRentalStatus() == RentalStatus.APPROVED));

        if (hasActiveRentals) {
            throw new IllegalStateException("Cannot delete item: It is currently rented out or approved for pickup.");
        }

        item.setStatus(ItemStatus.DELETED);
        itemRepo.save(item);

        List<Transaction> pendingTransactions = transactionRepo.findByItemOwnerUserId(item.getOwner().getUserId()).stream()
                .filter(t -> t.getItem().getItemId().equals(itemId) && t.getRentalStatus() == RentalStatus.PENDING_APPROVAL)
                .toList();

        for (Transaction t : pendingTransactions) {
            t.setRentalStatus(RentalStatus.REJECTED);
        }
        transactionRepo.saveAll(pendingTransactions);
    }

    public ItemAddUpdateResponseDTO updateItem(ItemAddUpdateDTO itemAddUpdateDTO, UUID itemId) {
        Items item = itemRepo.findById(itemId)
                .orElseThrow(() -> new EntityNotFoundException("Item not found"));

        if (item.getStatus() == ItemStatus.DELETED) {
            throw new IllegalStateException("Cannot update an item that has been deleted.");
        }

        Users currentUser = getAuthenticatedUser();
        if (!item.getOwner().getUserId().equals(currentUser.getUserId())) {
            throw new IllegalStateException("Unauthorized: You cannot update someone else's item.");
        }

        mapper.updateItemDto(itemAddUpdateDTO, item);
        Set<Category> categorySet = new HashSet<>(categoryRepo.findAllById(itemAddUpdateDTO.getCategorySet()));
        item.setCategorySet(categorySet);
        return mapper.toItemAddResponseDto(itemRepo.save(item));
    }

    // <-- CLEANED: Search no longer needs state, just pincode -->
    public List<SearchResultDTO> search(String query, UUID categoryId, String pincode) {
        Specification<Items> spec = (root, criteriaQuery, criteriaBuilder) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(criteriaBuilder.equal(root.get("status"), ItemStatus.AVAILABLE));
            predicates.add(criteriaBuilder.equal(root.get("owner").get("accountStatus"), UserAccountStatus.ACTIVE));

            if (categoryId != null) {
                predicates.add(criteriaBuilder.equal(root.join("categorySet").get("categoryId"), categoryId));
            }

            // FILTER 2: PIN Code (Standardized exact match)
            if (pincode != null && !pincode.isBlank()) {
                predicates.add(criteriaBuilder.equal(
                        root.get("owner").get("userPincode"),
                        pincode.trim()
                ));
            }

            if (query != null && !query.isBlank()) {
                String[] keywords = query.trim().toLowerCase().split("\\s+");
                for (String word : keywords) {
                    predicates.add(criteriaBuilder.like(criteriaBuilder.lower(root.get("itemName")), "%" + word + "%"));
                }
            }
            return criteriaBuilder.and(predicates.toArray(new Predicate[0]));
        };

        List<Items> items = itemRepo.findAll(spec);
        return items.stream().map(mapper::toSearchResultDto).toList();
    }
}