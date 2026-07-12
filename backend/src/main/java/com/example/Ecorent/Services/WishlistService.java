package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.DtoMapper;
import com.example.Ecorent.DTOs.ItemDisplayResponseDTO;
import com.example.Ecorent.Model.Items;
import com.example.Ecorent.Model.Users;
import com.example.Ecorent.Repo.ItemRepo;
import com.example.Ecorent.Repo.UserRepo;
import jakarta.persistence.EntityNotFoundException;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class WishlistService {

    private final UserRepo userRepo;
    private final ItemRepo itemRepo;
    private final DtoMapper mapper;

    @Transactional
    public void toggleWishlistItem(UUID itemId) {
        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();

        Items item = itemRepo.findById(itemId)
                .orElseThrow(() -> new EntityNotFoundException("Item not found"));

        // BUSINESS LOGIC FIX: Block users from adding their own items to their wishlist
        if (item.getOwner().getUserId().equals(currentUserId)) {
            throw new IllegalStateException("You cannot add your own items to your wishlist.");
        }

        Users user = userRepo.findById(currentUserId)
                .orElseThrow(() -> new EntityNotFoundException("User not found"));

        if (user.getWishListItems().contains(item)) {
            user.getWishListItems().remove(item);
        } else {
            user.getWishListItems().add(item);
        }

        userRepo.save(user);
    }

    public List<ItemDisplayResponseDTO> getUserWishlist() {
        UUID currentUserId = ((Users) SecurityContextHolder.getContext().getAuthentication().getPrincipal()).getUserId();

        // N+1 FIX: Use the optimized JOIN FETCH query instead of standard JPA getters
        return itemRepo.findWishlistItemsByUserId(currentUserId).stream()
                .map(mapper::toItemDisplayResponseDTO)
                .toList();
    }
}