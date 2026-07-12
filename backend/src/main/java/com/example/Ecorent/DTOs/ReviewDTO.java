package com.example.Ecorent.DTOs;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class ReviewDTO {

    private UUID reviewId;

    @NotNull(message = "Transaction ID cannot be null")
    private UUID transactionId;

    @NotNull(message = "Rating cannot be null")
    @Min(value = 1, message = "Rating must be at least 1")
    @Max(value = 5, message = "Rating cannot be more than 5")
    private Integer rating;

    private String comment;

    // Frontend UI Helpers (Read-Only)
    private UUID reviewerId;
    private String reviewerName;

    // REMOVED: revieweeId and revieweeName

    private UUID itemId;
}