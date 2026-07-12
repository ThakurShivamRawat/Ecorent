package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.DtoMapper;
import com.example.Ecorent.DTOs.ReviewDTO;
import com.example.Ecorent.Model.Review;
import com.example.Ecorent.Model.Status.RentalStatus;
import com.example.Ecorent.Model.Transaction;
import com.example.Ecorent.Model.Users;
import com.example.Ecorent.Repo.ReviewRepo;
import com.example.Ecorent.Repo.TransactionRepo;
import jakarta.persistence.EntityNotFoundException;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ReviewService {

    private final ReviewRepo reviewRepo;
    private final TransactionRepo transactionRepo;
    private final DtoMapper mapper;

    @Transactional
    public ReviewDTO submitReview(ReviewDTO dto) {
        Transaction transaction = transactionRepo.findById(dto.getTransactionId())
                .orElseThrow(() -> new EntityNotFoundException("Transaction not found"));

        Users currentUser = (Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal();

        // 1. Ensure the rental is finished before allowing feedback
        if (transaction.getRentalStatus() != RentalStatus.RETURNED && transaction.getRentalStatus() != RentalStatus.CLOSED) {
            throw new IllegalStateException("You can only review a transaction after the item has been returned or closed.");
        }

        // 2. "At most two reviews" - Check if THIS specific user has already reviewed this transaction
        if (reviewRepo.existsByReviewerUserIdAndTransactionTransactionId(currentUser.getUserId(), transaction.getTransactionId())) {
            throw new IllegalStateException("You have already submitted your review for this transaction.");
        }

        // 3. AUTHORIZATION: Ensure the currentUser is either the Borrower OR the Owner
        boolean isBorrower = transaction.getUser().getUserId().equals(currentUser.getUserId());
        boolean isOwner = transaction.getItem().getOwner().getUserId().equals(currentUser.getUserId());

        if (!isBorrower && !isOwner) {
            throw new IllegalStateException("Unauthorized: Only the borrower or the owner involved in this transaction can leave a review.");
        }

        // 4. Save the Review
        Review review = new Review();
        review.setRating(dto.getRating());
        review.setComment(dto.getComment());
        review.setTransaction(transaction);
        review.setItem(transaction.getItem());
        review.setReviewer(currentUser); // Could be borrower or owner

        return mapper.toReviewDto(reviewRepo.save(review));
    }

    public List<ReviewDTO> getItemReviews(UUID itemId) {
        return reviewRepo.findByItemItemId(itemId)
                .stream()
                // NEW LOGIC: Exclude reviews where the reviewer is the owner of the item
                .filter(review -> !review.getReviewer().getUserId().equals(review.getItem().getOwner().getUserId()))
                .map(mapper::toReviewDto)
                .toList();
    }

    @Transactional
    public void deleteReview(UUID reviewId) {
        Review review = reviewRepo.findById(reviewId)
                .orElseThrow(() -> new EntityNotFoundException("Review not found"));

        Users currentUser = (Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal();

        // Security check: Only the person who wrote the review can delete it
        if (!review.getReviewer().getUserId().equals(currentUser.getUserId())) {
            throw new IllegalStateException("Unauthorized: You can only delete your own reviews.");
        }

        reviewRepo.delete(review);
    }
}