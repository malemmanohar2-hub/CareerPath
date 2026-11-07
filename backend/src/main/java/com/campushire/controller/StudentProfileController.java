package com.campushire.controller;

import com.campushire.dto.StudentDtos.AcademicRecordRequest;
import com.campushire.dto.StudentDtos.AcademicRecordResponse;
import com.campushire.dto.StudentDtos.DashboardResponse;
import com.campushire.dto.StudentDtos.ProfileResponse;
import com.campushire.dto.StudentDtos.UpdateProfileRequest;
import com.campushire.security.AuthUser;
import com.campushire.service.ProfileService;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Role STUDENT only (enforced in SecurityConfig). The student is always the logged-in user, never an id in the URL. */
@RestController
@RequestMapping("/api/students")
@RequiredArgsConstructor
public class StudentProfileController {

    private final ProfileService profiles;

    @GetMapping("/me")
    public ProfileResponse me(@AuthenticationPrincipal AuthUser user) {
        return profiles.get(user.id());
    }

    @PutMapping("/me")
    public ProfileResponse update(@AuthenticationPrincipal AuthUser user, @Valid @RequestBody UpdateProfileRequest body) {
        return profiles.update(user.id(), body);
    }

    @GetMapping("/me/dashboard")
    public DashboardResponse dashboard(@AuthenticationPrincipal AuthUser user) {
        return profiles.dashboard(user.id());
    }

    @PostMapping(value = "/me/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<Void> uploadPhoto(@AuthenticationPrincipal AuthUser user, @RequestPart("file") MultipartFile file) {
        profiles.uploadPhoto(user.id(), file);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me/photo")
    public ResponseEntity<byte[]> photo(@AuthenticationPrincipal AuthUser user) {
        ProfileService.Photo photo = profiles.photo(user.id());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.contentType()))
                .cacheControl(CacheControl.noStore())
                .body(photo.data());
    }

    // ---- academic history

    @GetMapping("/academics")
    public List<AcademicRecordResponse> academics(@AuthenticationPrincipal AuthUser user) {
        return profiles.listAcademics(user.id());
    }

    @PostMapping("/academics")
    @org.springframework.web.bind.annotation.ResponseStatus(HttpStatus.CREATED)
    public AcademicRecordResponse addAcademic(@AuthenticationPrincipal AuthUser user,
                                              @Valid @RequestBody AcademicRecordRequest body) {
        return profiles.addAcademic(user.id(), body);
    }

    @PutMapping("/academics/{id}")
    public AcademicRecordResponse updateAcademic(@AuthenticationPrincipal AuthUser user, @PathVariable Long id,
                                                 @Valid @RequestBody AcademicRecordRequest body) {
        return profiles.updateAcademic(user.id(), id, body);
    }

    @DeleteMapping("/academics/{id}")
    public ResponseEntity<Void> deleteAcademic(@AuthenticationPrincipal AuthUser user, @PathVariable Long id) {
        profiles.deleteAcademic(user.id(), id);
        return ResponseEntity.noContent().build();
    }
}
