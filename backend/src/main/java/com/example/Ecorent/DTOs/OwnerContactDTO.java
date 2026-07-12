package com.example.Ecorent.DTOs;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.UUID;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class OwnerContactDTO {
    private UUID ownerId;
    private String ownerName;
    private String userCity;
    private String userState; // <-- ADDED: State field
    private String phoneNumber; // Kept NULL by default for privacy
}