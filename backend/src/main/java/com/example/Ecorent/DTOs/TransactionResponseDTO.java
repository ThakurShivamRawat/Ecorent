package com.example.Ecorent.DTOs;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class TransactionResponseDTO {
    private UUID transactionId;
    private String itemName;
    private java.math.BigDecimal totalCost;
    private String paymentStatus;
    private String rentalStatus;
    private java.time.LocalDateTime transactionTime;
    private Integer quantity;
}