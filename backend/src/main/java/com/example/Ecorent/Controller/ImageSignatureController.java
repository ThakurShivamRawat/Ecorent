package com.example.Ecorent.Controller;

import com.example.Ecorent.Services.ImageService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/images")
@RequiredArgsConstructor
public class ImageSignatureController {

    private final ImageService imageService;

    @GetMapping("/signature")
    public ResponseEntity<Map<String, Object>> getSignature(
            @RequestParam(defaultValue = "ecorent_items") String folder) {

        Map<String, Object> signatureData = imageService.generateCloudinarySignature(folder);
        return ResponseEntity.ok(signatureData);
    }
}