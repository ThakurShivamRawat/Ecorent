package com.example.Ecorent.DTOs;

import com.example.Ecorent.Model.Status.ItemStatus;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.UUID;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class SearchResultDTO {
    private UUID itemId;
    private String itemName;
    private String imageURl;
    private BigDecimal pricePerDay;
    private String userCity;
    private String userState;
    private ItemStatus status;
}
