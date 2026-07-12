package com.example.Ecorent.Services;

import com.example.Ecorent.DTOs.CategoryDTO;
import com.example.Ecorent.DTOs.DtoMapper;
import com.example.Ecorent.Model.Category;
import com.example.Ecorent.Repo.CategoryRepo;
import com.example.Ecorent.Repo.ItemRepo;
import jakarta.persistence.EntityNotFoundException;
import lombok.AllArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@AllArgsConstructor
public class CategoryService {

    private final CategoryRepo categoryRepo;
    private final DtoMapper mapper;
    private final ItemRepo itemRepo;

    @Transactional
    public CategoryDTO createCategory(CategoryDTO dto) {
        Category category = mapper.toCategoryEntity(dto);
        Category savedCategory = categoryRepo.save(category);
        return mapper.toCategoryDto(savedCategory);
    }

    @Transactional
    public CategoryDTO updateCategory(UUID id, CategoryDTO updateDto) {
        Category existingCategory = categoryRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Category not found with ID: " + id));

        // Protect the Category Name (updateDto fields are guaranteed not-null by @Valid in Controller)
        if (!existingCategory.getCategoryName().equalsIgnoreCase(updateDto.getCategoryName())) {
            throw new IllegalStateException(
                    "Changing a category name is prohibited to maintain marketplace integrity. " +
                            "You may only update the category image or other metadata."
            );
        }

        existingCategory.setCategoryImageUrl(updateDto.getCategoryImageUrl());

        Category savedCategory = categoryRepo.save(existingCategory);
        return mapper.toCategoryDto(savedCategory);
    }

    @Transactional
    public void deleteCategory(UUID id) {
        Category category = categoryRepo.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("Category not found with ID: " + id));

        long assignedItemCount = itemRepo.countByCategorySetContaining(category);

        if (assignedItemCount > 0) {
            throw new IllegalStateException(
                    "Cannot delete category '" + category.getCategoryName() +
                            "' because it is assigned to " + assignedItemCount + " item(s)."
            );
        }

        categoryRepo.delete(category);
    }

    @Transactional(readOnly = true)
    public List<CategoryDTO> getAllCategories() {
        return categoryRepo.findAll().stream()
                .map(mapper::toCategoryDto)
                .collect(Collectors.toList());
    }
}