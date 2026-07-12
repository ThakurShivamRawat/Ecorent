package com.example.Ecorent.Controller;

import com.example.Ecorent.DTOs.*;
import com.example.Ecorent.Services.AuthService;
import com.example.Ecorent.Services.UserService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor; // NEW
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor // Replaces @AllArgsConstructor and @Autowired
public class UserController {

    private final UserService userService;
    private final AuthService authService;

    @PostMapping("/register")
    public ResponseEntity<UserCreateDTO> userCreation(@Valid @RequestBody UserCreateDTO userCredential) {
        UserCreateDTO createdUser = userService.createAccount(userCredential);
        return ResponseEntity.status(HttpStatus.CREATED).body(createdUser);
    }

    @PostMapping("/login")
    public ResponseEntity<UserLoginResponseDTO> userLogin(@Valid @RequestBody UserLoginDTO userLoginDTO){
        UserLoginResponseDTO userLoginResponseDTO = authService.userLogin(userLoginDTO);
        return ResponseEntity.status(HttpStatus.OK).body(userLoginResponseDTO);
    }

    @GetMapping("/profile")
    public ResponseEntity<ProfileInfoDTO> userProfile(){
        return ResponseEntity.status(HttpStatus.OK).body(userService.userProfile());
    }

    @PostMapping("/admin/login")
    public ResponseEntity<UserLoginResponseDTO> adminLogin(@Valid @RequestBody AdminLoginDTO adminLoginDTO) {
        return ResponseEntity.ok(authService.adminLogin(adminLoginDTO));
    }

    @PutMapping("/profile/update")
    public ResponseEntity<ProfileInfoDTO> updateProfile(@Valid @RequestBody UserUpdateDTO updateDTO) {
        return ResponseEntity.ok(userService.updateProfile(updateDTO));
    }

    @PostMapping("/profile/verify-aadhaar")
    public ResponseEntity<ProfileInfoDTO> verifyAadhaar(@Valid @RequestBody AadhaarVerifyDTO aadhaarDTO) {
        return ResponseEntity.ok(userService.verifyAadhaarManual(aadhaarDTO));
    }

    @DeleteMapping("/profile/deactivate")
    public ResponseEntity<Void> deactivateAccount() {
        userService.deactivateAccount();
        return ResponseEntity.noContent().build();
    }
}