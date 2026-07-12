package com.example.Ecorent.DTOs;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class TransactionRequestDTO {
    @NotNull
    private UUID itemId;
    @NotNull
    private java.time.LocalDateTime rentTime;
    @NotNull
    private java.time.LocalDateTime returnTime;

    // NEW: Add requested quantity
    @NotNull
    @Min(1)
    private Integer quantity;
}