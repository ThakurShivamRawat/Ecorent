package com.example.Ecorent.DTOs;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;


@Data
@AllArgsConstructor
@NoArgsConstructor
public class AdminLoginDTO {
    @NotNull
    private String adminId;
    @NotNull
    private String password;
}