package com.example.Ecorent.DTOs;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;

@AllArgsConstructor
@NoArgsConstructor
@Data
public class UserCreateDTO {

    @NotNull
    private String userFullName;

    @NotNull
    @Pattern(regexp = "^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=\\S+$)(?=.*[@#$%^&+=!]).{8,}$",message = "Password should  contain atleast one small,one capital,one special character,and digit and minimum 8 character")
    private String userPassword;

    @NotNull
    @Pattern(regexp = "^[6-9][0-9]{9}$",message = "Phone number should contain 10 digits")
    private String phoneNumber;

    @NotNull
    private LocalDate userDob;

    @NotNull
    private String userCity;

    @NotNull
    private String userState;

    // <-- NEW: Added Pincode field -->
    @NotNull
    @Pattern(regexp = "^[0-9]{6}$", message = "PIN code must be exactly 6 digits")
    private String userPincode;
}