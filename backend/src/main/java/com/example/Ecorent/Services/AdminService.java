package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.*;
import com.example.Ecorent.Model.Items;
import com.example.Ecorent.Model.Status.ItemStatus;
import com.example.Ecorent.Model.Status.RentalStatus;
import com.example.Ecorent.Model.Status.UserAccountStatus;
import com.example.Ecorent.Model.Transaction;
import com.example.Ecorent.Model.Users;
import com.example.Ecorent.Repo.*;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AdminService {

    private final UserRepo userRepo;
    private final ItemRepo itemRepo;
    private final TransactionRepo transactionRepo;
    private final ReviewRepo reviewRepo;
    private final DtoMapper mapper;

    // --- DASHBOARD STATS ---
    public DashboardStatsDTO getStats() {
        return new DashboardStatsDTO(
                userRepo.count(),
                itemRepo.count(),
                transactionRepo.count()
        );
    }

    // --- USER CONTROL ---
    public List<ProfileInfoDTO> getAllUsers() {
        return userRepo.findAll().stream()
                .map(mapper::toProfileInfoDto)
                .toList();
    }

    @Transactional
    public void deactivateUser(UUID userId) {
        Users user = userRepo.findById(userId)
                .orElseThrow(() -> new EntityNotFoundException("User not found"));

        // 1. STRANDED ASSET CHECK: Block if user is active in ANY transaction (as borrower or owner)
        List<Transaction> borrowerTx = transactionRepo.findByUserUserId(userId);
        List<Transaction> ownerTx = transactionRepo.findByItemOwnerUserId(userId);

        boolean isBusy = borrowerTx.stream().anyMatch(t -> t.getRentalStatus() == RentalStatus.ACTIVE || t.getRentalStatus() == RentalStatus.APPROVED) ||
                ownerTx.stream().anyMatch(t -> t.getRentalStatus() == RentalStatus.ACTIVE || t.getRentalStatus() == RentalStatus.APPROVED);

        if (isBusy) {
            throw new IllegalStateException("Cannot deactivate user: They have active rentals that must be finalized first.");
        }

        // 2. CLEANUP: Soft-delete all items belonging to this user
        List<Items> userItems = itemRepo.findByOwnerUserId(userId);
        userItems.forEach(item -> item.setStatus(ItemStatus.DELETED));
        itemRepo.saveAll(userItems);

        // 3. CLEANUP: Reject all pending transactions involving this user
        List<Transaction> allRelevantTx = new ArrayList<>();
        allRelevantTx.addAll(borrowerTx);
        allRelevantTx.addAll(ownerTx);

        List<Transaction> toReject = allRelevantTx.stream()
                .filter(t -> t.getRentalStatus() == RentalStatus.PENDING_APPROVAL)
                .peek(t -> t.setRentalStatus(RentalStatus.REJECTED))
                .toList();

        transactionRepo.saveAll(toReject);

        // 4. DEACTIVATE USER
        user.setAccountStatus(UserAccountStatus.DELETED);
        userRepo.save(user);
    }

    // --- ITEM CONTROL ---
    public List<ItemDisplayResponseDTO> getAllItems() {
        return itemRepo.findAll().stream()
                .map(mapper::toItemDisplayResponseDTO)
                .toList();
    }

    @Transactional
    public void deleteItem(UUID itemId) {
        Items item = itemRepo.findById(itemId)
                .orElseThrow(() -> new EntityNotFoundException("Item not found"));

        // STRANDED ASSET CHECK: Block if this item is currently with a borrower
        boolean isItemBusy = transactionRepo.findByItemOwnerUserId(item.getOwner().getUserId()).stream()
                .anyMatch(t -> t.getItem().getItemId().equals(itemId) &&
                        (t.getRentalStatus() == RentalStatus.ACTIVE || t.getRentalStatus() == RentalStatus.APPROVED));

        if (isItemBusy) {
            throw new IllegalStateException("Cannot delete item: It is currently active in a rental session.");
        }

        // SOFT DELETE
        item.setStatus(ItemStatus.DELETED);
        itemRepo.save(item);

        // CLEANUP: Reject pending requests specifically for this item
        List<Transaction> pendingForItem = transactionRepo.findByItemOwnerUserId(item.getOwner().getUserId()).stream()
                .filter(t -> t.getItem().getItemId().equals(itemId) && t.getRentalStatus() == RentalStatus.PENDING_APPROVAL)
                .peek(t -> t.setRentalStatus(RentalStatus.REJECTED))
                .toList();

        transactionRepo.saveAll(pendingForItem);
    }

    // --- TRANSACTION CONTROL ---
    public List<TransactionDTO> getAllTransactions() {
        return transactionRepo.findAll().stream()
                .map(mapper::toTransactionDto)
                .toList();
    }

    // --- REVIEW CONTROL ---
    @Transactional
    public void deleteReview(UUID reviewId) {
        if (!reviewRepo.existsById(reviewId)) {
            throw new EntityNotFoundException("Review not found");
        }
        reviewRepo.deleteById(reviewId);
    }

    public List<ReviewDTO> getAllReviews() {
        return reviewRepo.findAll().stream()
                .map(mapper::toReviewDto)
                .toList();
    }
}