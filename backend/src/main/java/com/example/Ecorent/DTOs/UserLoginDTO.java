package com.example.Ecorent.DTOs;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.*;

@AllArgsConstructor
@NoArgsConstructor
@Data
public class UserLoginDTO {

    @NotNull
    @Pattern(regexp = "^[6-9][0-9]{9}$", message="Number should be 10 digits")
    private String phoneNumber;

    @NotNull
    @Pattern(regexp = "^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=\\S+$)(?=.*[@#$%^&+=!]).{8,}$",message = "Password should  contain atleast one small,one capital,one special character,and digit and minimum 8 character")
    private String userPassword;
}
