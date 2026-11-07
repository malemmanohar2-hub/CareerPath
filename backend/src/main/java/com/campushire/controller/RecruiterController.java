package com.campushire.controller;

import com.campushire.dto.RecruiterDtos.DocumentResponse;
import com.campushire.dto.RecruiterDtos.RecruiterProfileResponse;
import com.campushire.dto.RecruiterDtos.UpdateCompanyRequest;
import com.campushire.dto.RecruiterDtos.UpdateRecruiterRequest;
import com.campushire.security.AuthUser;
import com.campushire.service.RecruiterService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * RECRUITER only. The recruiter and company are always derived from the login. Note: the company itself is created
 * at registration (POST /api/auth/register/recruiter); here the recruiter completes and maintains it.
 */
@RestController
@RequestMapping("/api/recruiters")
@RequiredArgsConstructor
public class RecruiterController {

    private final RecruiterService recruiters;

    @GetMapping("/me")
    public RecruiterProfileResponse me(@AuthenticationPrincipal AuthUser u) {
        return recruiters.me(u.id());
    }

    @PutMapping("/me")
    public RecruiterProfileResponse updateMe(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody UpdateRecruiterRequest body) {
        return recruiters.updateMe(u.id(), body);
    }

    @PutMapping("/company")
    public RecruiterProfileResponse updateCompany(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody UpdateCompanyRequest body) {
        return recruiters.updateCompany(u.id(), body);
    }

    @PostMapping("/company/resubmit")
    public RecruiterProfileResponse resubmit(@AuthenticationPrincipal AuthUser u, HttpServletRequest req) {
        return recruiters.resubmit(u.id(), req.getRemoteAddr());
    }

    @GetMapping("/company/document-types")
    public List<String> documentTypes() {
        return RecruiterService.DOC_TYPES.stream().sorted().toList();
    }

    @GetMapping("/company/documents")
    public List<DocumentResponse> documents(@AuthenticationPrincipal AuthUser u) {
        return recruiters.documents(u.id());
    }

    @PostMapping(value = "/company/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public DocumentResponse addDocument(@AuthenticationPrincipal AuthUser u, @RequestParam String documentType,
                                        @RequestPart("file") MultipartFile file) {
        return recruiters.addDocument(u.id(), documentType, file);
    }

    @DeleteMapping("/company/documents/{id}")
    public ResponseEntity<Void> deleteDocument(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        recruiters.deleteDocument(u.id(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/company/documents/{id}/file")
    public ResponseEntity<byte[]> documentFile(@AuthenticationPrincipal AuthUser u, @PathVariable Long id,
                                               @RequestParam(defaultValue = "false") boolean inline) {
        RecruiterService.DocFile f = recruiters.download(u.id(), id);
        ContentDisposition cd = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(f.document().getOriginalFilename()).build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(f.contentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, cd.toString())
                .cacheControl(CacheControl.noStore())
                .body(f.data());
    }
}
