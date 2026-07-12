package com.example.Ecorent.DTOs;

import com.example.Ecorent.Model.Status.ItemStatus;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;


import java.math.BigDecimal;
import java.util.Set;
import java.util.UUID;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ItemAddUpdateDTO {

    @NotNull
    private String itemName;

    private String itemDescription;

    private String imageURl;

    @NotNull
    private Set<UUID> categorySet;

    @NotNull
    private Integer itemQuantity;

    private ItemStatus itemStatus;

    @NotNull
    private BigDecimal pricePerDay;

    private BigDecimal securityDeposit;
}
