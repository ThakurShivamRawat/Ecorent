package com.example.Ecorent.DTOs;

import com.example.Ecorent.Model.*;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;
import org.mapstruct.Named;

@Mapper(componentModel = "spring")
public interface DtoMapper {
    UserCreateDTO toUserCreateDto(Users user);
    Users toEntity(UserCreateDTO userCreation);

    Users toEntity(UserLoginDTO userLogin);
    UserLoginDTO toUserLoginDto(Users user);

    ProfileInfoDTO toProfileInfoDto(Users user);

    @Mapping(target = "categorySet",ignore = true)
    Items toItemEntity(ItemAddUpdateDTO itemAddDTO);

    ItemAddUpdateResponseDTO toItemAddResponseDto(Items item);

    // FIX 2: Explicitly map entity 'status' to DTO 'itemStatus'
    // ADD THIS HELPER METHOD: Automatically hides phone number for the public
    @Named("publicOwnerContact")
    default OwnerContactDTO mapPublicOwnerContact(Users user) {
        if (user == null) return null;
        // ADDED: user.getUserState() to the constructor
        return new OwnerContactDTO(user.getUserId(), user.getUserFullName(), user.getUserCity(), user.getUserState(), null);
    }

    // UPDATE THIS MAPPING:
    @Mapping(source = "owner", target = "owner", qualifiedByName = "publicOwnerContact")
    @Mapping(source = "status", target = "itemStatus")
    ItemDisplayResponseDTO toItemDisplayResponseDTO(Items item);

    // FIX 3: Ignore 'status' to prevent backdoor updates from malicious PUT requests
    @Mapping(target="itemId",ignore = true)
    @Mapping(target="owner",ignore = true)
    @Mapping(target="categorySet",ignore = true)
    @Mapping(target="status", ignore = true)
    void updateItemDto(ItemAddUpdateDTO itemAddUpdateDTO, @MappingTarget Items item);

    @Mapping(source = "owner.userCity", target = "userCity")
    @Mapping(source = "owner.userState", target = "userState")
    SearchResultDTO toSearchResultDto(Items item);

    CategoryDTO toCategoryDto(Category category);
    Category toCategoryEntity(CategoryDTO categoryDTO);

    @Mapping(source = "item.itemId", target = "itemId")
    @Mapping(source = "item.itemName", target = "itemName")
    @Mapping(source = "user.userId", target = "borrowerId")
    TransactionDTO toTransactionDto(Transaction transaction);

    // COMPLETELY CLEANED: Removed the reviewee mappings to match the simplified model
    @Mapping(source = "transaction.transactionId", target = "transactionId")
    @Mapping(source = "reviewer.userId", target = "reviewerId")
    @Mapping(source = "reviewer.userFullName", target = "reviewerName")
    @Mapping(source = "item.itemId", target = "itemId")
    ReviewDTO toReviewDto(Review review);

    @Mapping(target = "userId", ignore = true)
    @Mapping(target = "userPassword", ignore = true)
    @Mapping(target = "phoneNumber", ignore = true)
    @Mapping(target = "role", ignore = true)
    @Mapping(target = "userAadhaar", ignore = true)
    @Mapping(target = "verificationStatus", ignore = true)
    void updateUserFromDto(UserUpdateDTO updateDTO, @MappingTarget Users user);
}