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
public class ItemAddUpdateResponseDTO {

    private UUID itemId;

    private String imageURl;

    private String itemDescription;

    private ItemStatus status;

    private Set<Category> categorySet;

    private int itemQuantity;

    private BigDecimal pricePerDay;

    private BigDecimal securityDeposit;
}
