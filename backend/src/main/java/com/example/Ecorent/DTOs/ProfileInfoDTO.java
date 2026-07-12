package com.example.Ecorent.DTOs;

import com.example.Ecorent.Model.Status.AadhaarStatus;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@AllArgsConstructor
@NoArgsConstructor
@Data
public class ProfileInfoDTO {

    private UUID userId;
    private String userFullName;
    private String userAadhaar;
    private java.time.LocalDate userDob;
    private String userCity;
    private String userState;

    // <-- NEW: Added Pincode field -->
    private String userPincode;

    private String phoneNumber;
    private AadhaarStatus verificationStatus;
}