package com.example.Ecorent.Controller;

import com.example.Ecorent.DTOs.ReviewDTO;
import com.example.Ecorent.Services.ReviewService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/reviews")
@RequiredArgsConstructor
public class ReviewController {

    private final ReviewService reviewService;

    // 1. Submit a Review (Borrower reviewing an Item)
    @PostMapping("/add")
    public ResponseEntity<ReviewDTO> submitReview(@Valid @RequestBody ReviewDTO dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reviewService.submitReview(dto));
    }

    // REMOVED: getUserReviews endpoint

    // 2. Get all Reviews for a specific Item (For Item Detail Page)
    @GetMapping("/item/{itemId}")
    public ResponseEntity<List<ReviewDTO>> getItemReviews(@PathVariable UUID itemId) {
        return ResponseEntity.ok(reviewService.getItemReviews(itemId));
    }

    // 3. Delete a Review
    @DeleteMapping("/delete/{reviewId}")
    public ResponseEntity<Void> deleteReview(@PathVariable UUID reviewId) {
        reviewService.deleteReview(reviewId);
        return ResponseEntity.noContent().build();
    }
}