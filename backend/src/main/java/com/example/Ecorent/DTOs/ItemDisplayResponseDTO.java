package com.example.Ecorent.DTOs;

import com.example.Ecorent.Model.Category;
import com.example.Ecorent.Model.Status.ItemStatus;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.Set;
import java.util.UUID;

@AllArgsConstructor
@NoArgsConstructor
@Data
public class ItemDisplayResponseDTO {

    private UUID itemId;
    private String itemName;
    private String itemDescription;
    private String imageURl;
    private Set<Category> categorySet;

    private OwnerContactDTO owner; // UPDATED: Replaced UUID with the secure DTO

    private ItemStatus itemStatus;
    private int itemQuantity;
    private BigDecimal pricePerDay;
    private BigDecimal securityDeposit;
}