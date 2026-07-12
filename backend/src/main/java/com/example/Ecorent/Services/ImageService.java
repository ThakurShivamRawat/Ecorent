package com.example.Ecorent.Services;

import com.cloudinary.Cloudinary;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ImageService {

    private final Cloudinary cloudinary;

    @Value("${cloudinary.api-key}")
    private String apiKey;

    @Value("${cloudinary.api-secret}")
    private String apiSecret;

    // Strict whitelist strictly locked down to items and categories
    private final List<String> ALLOWED_FOLDERS = List.of(
            "ecorent_items",
            "ecorent_categories"
    );

    public Map<String, Object> generateCloudinarySignature(String folderName) {

        // 1. Validate the requested folder against the strict whitelist
        if (!ALLOWED_FOLDERS.contains(folderName)) {
            throw new IllegalArgumentException("Invalid target folder for image upload.");
        }

        // 2. Generate timestamp
        long timestamp = System.currentTimeMillis() / 1000L;

        // 3. Define parameters with the dynamic, validated folder
        Map<String, Object> paramsToSign = new HashMap<>();
        paramsToSign.put("timestamp", timestamp);
        paramsToSign.put("folder", folderName);

        // 4. Generate signature
        String signature = cloudinary.apiSignRequest(paramsToSign, apiSecret);

        // 5. Build response map
        Map<String, Object> signatureData = new HashMap<>();
        signatureData.put("signature", signature);
        signatureData.put("timestamp", timestamp);
        signatureData.put("api_key", apiKey);
        signatureData.put("cloud_name", cloudinary.config.cloudName);
        signatureData.put("folder", folderName); // Send the folder back so React knows what to append

        return signatureData;
    }
}