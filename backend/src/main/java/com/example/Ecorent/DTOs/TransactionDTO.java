package com.example.Ecorent.DTOs;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class TransactionDTO {
    private UUID transactionId;
    private String paymentStatus;
    private String rentalStatus;
    private LocalDateTime transactionTime;
    private UUID itemId;
    private String itemName;
    private UUID borrowerId;
    private LocalDateTime rentTime;
    private LocalDateTime returnTime;
    private BigDecimal totalCost;
    private Integer quantity;
}