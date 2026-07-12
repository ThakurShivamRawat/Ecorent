package com.example.Ecorent.Controller;

import com.example.Ecorent.DTOs.ItemDisplayResponseDTO;
import com.example.Ecorent.Services.WishlistService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/wishlist")
@RequiredArgsConstructor
public class WishlistController {

    private final WishlistService wishlistService;

    @PostMapping("/toggle/{itemId}")
    public ResponseEntity<Void> toggleWishlistItem(@PathVariable UUID itemId) {
        wishlistService.toggleWishlistItem(itemId);
        return ResponseEntity.ok().build();
    }

    @GetMapping
    public ResponseEntity<List<ItemDisplayResponseDTO>> getWishlist() {
        return ResponseEntity.ok(wishlistService.getUserWishlist());
    }
}