package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.DtoMapper;
import com.example.Ecorent.DTOs.TransactionDTO;
import com.example.Ecorent.DTOs.TransactionRequestDTO;
import com.example.Ecorent.Model.*;
import com.example.Ecorent.Model.Status.AadhaarStatus; // <-- IMPORTED
import com.example.Ecorent.Model.Status.ItemStatus;
import com.example.Ecorent.Model.Status.PaymentStatus;
import com.example.Ecorent.Model.Status.RentalStatus;
import com.example.Ecorent.Repo.ItemRepo;
import com.example.Ecorent.Repo.TransactionRepo;
import jakarta.persistence.EntityNotFoundException;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.retry.annotation.Retryable;
import org.springframework.retry.annotation.Backoff;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TransactionService {

    private final TransactionRepo transactionRepo;
    private final ItemRepo itemRepo;
    private final DtoMapper mapper;

    @Transactional
    public TransactionDTO initiateRental(TransactionRequestDTO request) {
        if (request.getRentTime().isBefore(LocalDateTime.now())) {
            throw new IllegalStateException("Rental start time cannot be in the past.");
        }
        if (!request.getReturnTime().isAfter(request.getRentTime())) {
            throw new IllegalStateException("Return time must be strictly after the rental start time.");
        }

        Items item = itemRepo.findById(request.getItemId())
                .orElseThrow(() -> new EntityNotFoundException("Item not found"));

        if (item.getItemQuantity() < request.getQuantity()) {
            throw new IllegalStateException("Only " + item.getItemQuantity() + " units available.");
        }

        Users borrower = (Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal();

        // --- IDENTITY GATEWAY ---
        if (borrower.getVerificationStatus() != AadhaarStatus.VERIFIED) {
            throw new IllegalStateException("Identity Verification Required: You must verify your Aadhaar before you can request a rental.");
        }

        // ANTI-SPAM GUARDRAIL: Prevent a user from requesting the same item multiple times simultaneously
        boolean alreadyRequested = transactionRepo.findByUserUserId(borrower.getUserId()).stream()
                .anyMatch(t -> t.getItem().getItemId().equals(item.getItemId()) &&
                        (t.getRentalStatus() == RentalStatus.PENDING_APPROVAL ||
                                t.getRentalStatus() == RentalStatus.APPROVED ||
                                t.getRentalStatus() == RentalStatus.ACTIVE));

        if (alreadyRequested) {
            throw new IllegalStateException("You already have an active or pending request for this item. Please wait for the owner to respond or complete your current rental.");
        }

        // NEW GUARDRAIL: Prevent owners from renting their own items
        if (item.getOwner().getUserId().equals(borrower.getUserId())) {
            throw new IllegalStateException("You cannot rent your own item.");
        }

        long days = Math.max(1, Duration.between(request.getRentTime(), request.getReturnTime()).toDays());
        BigDecimal costPerItem = item.getPricePerDay().multiply(BigDecimal.valueOf(days));
        BigDecimal totalCost = costPerItem.multiply(BigDecimal.valueOf(request.getQuantity()));

        Transaction t = new Transaction();
        t.setItem(item);
        t.setUser(borrower);
        t.setTotalCost(totalCost);
        t.setQuantity(request.getQuantity());
        t.setRentTime(request.getRentTime());
        t.setReturnTime(request.getReturnTime());
        t.setPaymentStatus(PaymentStatus.UNPAID);
        t.setRentalStatus(RentalStatus.PENDING_APPROVAL);

        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    @Retryable(
            retryFor = { ObjectOptimisticLockingFailureException.class },
            maxAttempts = 3, // This equals 1 initial try + 2 retries
            backoff = @Backoff(delay = 100, multiplier = 2.0)
    )
    @Transactional
    public TransactionDTO approveRental(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getItem().getOwner().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the item owner can approve this request.");
        }

        if (t.getRentalStatus() != RentalStatus.PENDING_APPROVAL) {
            throw new IllegalStateException("Only pending requests can be approved.");
        }

        Items item = t.getItem();
        if (item.getItemQuantity() < t.getQuantity()) {
            throw new IllegalStateException("Not enough inventory remaining to approve this request.");
        }

        item.setItemQuantity(item.getItemQuantity() - t.getQuantity());
        if (item.getItemQuantity() == 0) {
            item.setStatus(ItemStatus.NOTAVAILABLE);
        }
        itemRepo.save(item);

        t.setRentalStatus(RentalStatus.APPROVED);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    @Transactional
    public TransactionDTO rejectRental(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getItem().getOwner().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the item owner can reject this request.");
        }

        if (t.getRentalStatus() != RentalStatus.PENDING_APPROVAL) {
            throw new IllegalStateException("Only pending requests can be rejected.");
        }

        t.setRentalStatus(RentalStatus.REJECTED);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    @Transactional
    public TransactionDTO confirmPayment(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getUser().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the renter can perform this action.");
        }

        if (t.getRentalStatus() != RentalStatus.APPROVED) {
            throw new IllegalStateException("Request must be approved by the owner before payment.");
        }

        if (t.getPaymentStatus() == PaymentStatus.PAID) {
            throw new IllegalStateException("This transaction has already been paid for.");
        }

        t.setPaymentStatus(PaymentStatus.PAID);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    @Transactional
    public TransactionDTO activateRental(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getUser().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the renter can perform this action.");
        }

        if (t.getPaymentStatus() == PaymentStatus.UNPAID) {
            throw new IllegalStateException("Payment must be completed before starting rental.");
        }

        if (t.getRentalStatus() != RentalStatus.APPROVED) {
            throw new IllegalStateException("Only approved requests can be activated.");
        }

        t.setRentalStatus(RentalStatus.ACTIVE);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    @Transactional
    public TransactionDTO returnRental(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getItem().getOwner().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the owner can perform this action.");
        }

        if (t.getRentalStatus() != RentalStatus.ACTIVE) {
            throw new IllegalStateException("Only currently active rentals can be returned.");
        }

        // The item is physically back, but not yet inspected/restocked.
        t.setRentalStatus(RentalStatus.RETURNED);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    // --- THE NEW SECURITY DEPOSIT & RESTOCK GATEWAY ---
    @Retryable(
            retryFor = { ObjectOptimisticLockingFailureException.class },
            maxAttempts = 3,
            backoff = @Backoff(delay = 100, multiplier = 2.0)
    )
    @Transactional
    public TransactionDTO finalizeReturn(UUID id, boolean isDamaged) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getItem().getOwner().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the owner can finalize this transaction.");
        }

        if (t.getRentalStatus() != RentalStatus.RETURNED) {
            throw new IllegalStateException("You can only finalize a return after the item has been physically marked as 'Returned'.");
        }

        Items item = t.getItem();
        BigDecimal securityDeposit = item.getSecurityDeposit() != null ? item.getSecurityDeposit() : BigDecimal.ZERO;

        if (isDamaged) {
            // TODO (Future Integration): Trigger Payment Gateway API to transfer securityDeposit to the Owner's Wallet
            System.out.println("ALERT: Item damaged. Retaining security deposit of " + securityDeposit + " for the Owner.");
        } else {
            // TODO (Future Integration): Trigger Payment Gateway API to release the securityDeposit hold on Borrower's credit card
            System.out.println("SUCCESS: Item safe. Refunding security deposit of " + securityDeposit + " to the Borrower.");
        }

        // Restock the inventory
        item.setItemQuantity(item.getItemQuantity() + t.getQuantity());
        if (item.getStatus() == ItemStatus.NOTAVAILABLE) {
            item.setStatus(ItemStatus.AVAILABLE);
        }
        itemRepo.save(item);

        // Terminate the transaction
        t.setRentalStatus(RentalStatus.CLOSED);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    @Retryable(
            retryFor = { ObjectOptimisticLockingFailureException.class },
            maxAttempts = 3,
            backoff = @Backoff(delay = 100, multiplier = 2.0)
    )
    @Transactional
    public TransactionDTO cancelUnpaidRental(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getItem().getOwner().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the owner can cancel this.");
        }

        if (t.getRentalStatus() != RentalStatus.APPROVED || t.getPaymentStatus() == PaymentStatus.PAID) {
            throw new IllegalStateException("You can only cancel approved, unpaid requests.");
        }

        Items item = t.getItem();
        item.setItemQuantity(item.getItemQuantity() + t.getQuantity());
        if (item.getStatus() == ItemStatus.NOTAVAILABLE) {
            item.setStatus(ItemStatus.AVAILABLE);
        }
        itemRepo.save(item);

        t.setRentalStatus(RentalStatus.REJECTED);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }

    public List<TransactionDTO> getHistory() {
        Users user = (Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        return transactionRepo.findByUserUserId(user.getUserId())
                .stream()
                .map(mapper::toTransactionDto)
                .toList();
    }

    public List<TransactionDTO> getOwnerRequests() {
        Users owner = (Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        return transactionRepo.findByItemOwnerUserId(owner.getUserId())
                .stream()
                .map(mapper::toTransactionDto)
                .toList();
    }

    @Retryable(
            retryFor = { ObjectOptimisticLockingFailureException.class },
            maxAttempts = 3,
            backoff = @Backoff(delay = 100, multiplier = 2.0)
    )
    @Transactional
    public TransactionDTO cancelMyRequest(UUID id) {
        Transaction t = transactionRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();
        if (!t.getUser().getUserId().equals(currentUserId)) {
            throw new AccessDeniedException("Unauthorized: Only the borrower can cancel their own request.");
        }

        // Borrowers can only cancel if they haven't paid yet
        if (t.getPaymentStatus() == PaymentStatus.PAID) {
            throw new IllegalStateException("You cannot cancel a request after payment has been made. Please contact the owner.");
        }
        if (t.getRentalStatus() != RentalStatus.PENDING_APPROVAL && t.getRentalStatus() != RentalStatus.APPROVED) {
            throw new IllegalStateException("This request can no longer be cancelled.");
        }

        // If the owner had already approved it, the inventory was deducted. We must give it back.
        if (t.getRentalStatus() == RentalStatus.APPROVED) {
            Items item = t.getItem();
            item.setItemQuantity(item.getItemQuantity() + t.getQuantity());
            if (item.getStatus() == ItemStatus.NOTAVAILABLE) {
                item.setStatus(ItemStatus.AVAILABLE);
            }
            itemRepo.save(item);
        }

        t.setRentalStatus(RentalStatus.CLOSED);
        return mapper.toTransactionDto(transactionRepo.save(t));
    }
}