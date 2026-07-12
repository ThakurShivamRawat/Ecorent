package com.example.Ecorent.DTOs;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UserUpdateDTO {
    @NotNull
    private String userFullName;

    @NotNull
    private String userCity;

    @NotNull
    private String userState;

    // <-- NEW: Added Pincode field -->
    @NotNull
    @Pattern(regexp = "^[0-9]{6}$", message = "PIN code must be exactly 6 digits")
    private String userPincode;

    @NotNull
    private java.time.LocalDate userDob;
}