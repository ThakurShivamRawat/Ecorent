package com.example.Ecorent.Services;

import com.example.Ecorent.Configuration.JwtToken;
import com.example.Ecorent.DTOs.AdminLoginDTO;
import com.example.Ecorent.DTOs.UserLoginDTO;
import com.example.Ecorent.DTOs.UserLoginResponseDTO;
import com.example.Ecorent.Model.Users;
import lombok.RequiredArgsConstructor; // NEW
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final JwtToken jwtToken;
    private final AuthenticationManager authenticationManager;

    public UserLoginResponseDTO userLogin(UserLoginDTO userLoginDTO){
        Authentication auth = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(userLoginDTO.getPhoneNumber(), userLoginDTO.getUserPassword())
        );

        Users user = (Users) auth.getPrincipal();
        String token = jwtToken.createToken(user);
        return new UserLoginResponseDTO(true, "Login successful", token);
    }

    public UserLoginResponseDTO adminLogin(AdminLoginDTO adminLoginDTO) {
        Authentication auth = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(adminLoginDTO.getAdminId(), adminLoginDTO.getPassword())
        );

        Users user = (Users) auth.getPrincipal();
        String token = jwtToken.createToken(user);
        return new UserLoginResponseDTO(true, "Admin Login Successful", token);
    }
}