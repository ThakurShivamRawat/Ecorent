package com.example.Ecorent.Controller;

import com.example.Ecorent.DTOs.ItemAddUpdateDTO;
import com.example.Ecorent.DTOs.ItemAddUpdateResponseDTO;
import com.example.Ecorent.DTOs.ItemDisplayResponseDTO;
import com.example.Ecorent.DTOs.SearchResultDTO;
import com.example.Ecorent.Services.ItemService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/items")
public class ItemController {

    private final ItemService itemService;

    @PostMapping("/add")
    public ResponseEntity<ItemAddUpdateResponseDTO> addItem(@Valid @RequestBody ItemAddUpdateDTO itemAddDTO){
        ItemAddUpdateResponseDTO itemAddResponseDTO=itemService.addItem(itemAddDTO);
        return ResponseEntity.status(HttpStatus.CREATED).body(itemAddResponseDTO);
    }

    @GetMapping("/display")
    public ResponseEntity<List<ItemDisplayResponseDTO>> displayListOfItems(){
        List<ItemDisplayResponseDTO> itemDisplayResponseDTO=itemService.displayListOfItems();
        return ResponseEntity.ok().body(itemDisplayResponseDTO);
    }

    @GetMapping("/display/{itemId}")
    public ResponseEntity<ItemDisplayResponseDTO> displayItem(@PathVariable UUID itemId){
        ItemDisplayResponseDTO itemDisplayResponseDTO=itemService.displayItem(itemId);
        return ResponseEntity.ok().body(itemDisplayResponseDTO);
    }

    @DeleteMapping("/delete/{itemId}")
    public ResponseEntity<String> deleteItem(@Valid @PathVariable UUID itemId){
        itemService.deleteItem(itemId);
        return ResponseEntity.status(HttpStatus.NO_CONTENT).build();
    }

    @PutMapping("/update/{itemId}")
    public ResponseEntity<ItemAddUpdateResponseDTO> updateItem(@Valid @RequestBody ItemAddUpdateDTO itemAddUpdateDTO,@PathVariable UUID itemId){
        ItemAddUpdateResponseDTO itemAddUpdateResponseDTO=itemService.updateItem(itemAddUpdateDTO,itemId);
        return ResponseEntity.ok().body(itemAddUpdateResponseDTO);
    }

    // <-- CLEANED: Removed 'state' parameter -->
    @GetMapping("/search")
    public ResponseEntity<List<SearchResultDTO>> search(
            @RequestParam(required = false) String query,
            @RequestParam(required = false) UUID categoryId,
            @RequestParam(required = false) String pincode){

        List<SearchResultDTO> searchResultDTOList=itemService.search(query, categoryId, pincode);
        return ResponseEntity.ok(searchResultDTOList);
    }
}