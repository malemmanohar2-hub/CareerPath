package com.campushire.controller;

import com.campushire.dto.AdminDtos.AccountStatusChange;
import com.campushire.dto.AdminDtos.ApprovalDecision;
import com.campushire.dto.AdminDtos.CompanyRow;
import com.campushire.dto.AdminDtos.CompanyStatusChange;
import com.campushire.dto.AdminDtos.DashboardResponse;
import com.campushire.dto.AdminDtos.DocumentRow;
import com.campushire.dto.AdminDtos.EnrollmentDecision;
import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.AdminDtos.RecruiterRow;
import com.campushire.dto.AdminDtos.StudentRow;
import com.campushire.security.AuthUser;
import com.campushire.service.AdminService;
import com.campushire.service.RecruiterService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Placement-office console. URL-level ADMIN rule in SecurityConfig, plus @PreAuthorize as a second lock. */
@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class AdminController {

    private final AdminService admin;

    @GetMapping("/dashboard")
    public DashboardResponse dashboard() {
        return admin.dashboard();
    }

    // ---- students
    @GetMapping("/students")
    public PageResponse<StudentRow> students(@RequestParam(required = false) String q,
                                             @RequestParam(required = false) String enrollment,
                                             @RequestParam(required = false) String status,
                                             @RequestParam(defaultValue = "0") int page,
                                             @RequestParam(defaultValue = "20") int size) {
        return admin.students(q, enrollment, status, page, size);
    }

    @PatchMapping("/students/{profileId}/enrollment")
    public ResponseEntity<Void> reviewEnrollment(@AuthenticationPrincipal AuthUser me, @PathVariable Long profileId,
                                                 @Valid @RequestBody EnrollmentDecision body, HttpServletRequest req) {
        admin.reviewEnrollment(me.id(), profileId, body, req.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    // ---- accounts
    @PatchMapping("/users/{userId}/status")
    public ResponseEntity<Void> accountStatus(@AuthenticationPrincipal AuthUser me, @PathVariable Long userId,
                                              @Valid @RequestBody AccountStatusChange body, HttpServletRequest req) {
        admin.changeAccountStatus(me.id(), userId, body, req.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    // ---- recruiters / companies
    @GetMapping("/recruiters")
    public PageResponse<RecruiterRow> recruiters(@RequestParam(required = false) String q,
                                                 @RequestParam(required = false) String status,
                                                 @RequestParam(defaultValue = "0") int page,
                                                 @RequestParam(defaultValue = "20") int size) {
        return admin.recruiters(q, status, page, size);
    }

    @PatchMapping("/recruiters/{id}/approval")
    public ResponseEntity<Void> approval(@AuthenticationPrincipal AuthUser me, @PathVariable Long id,
                                         @Valid @RequestBody ApprovalDecision body, HttpServletRequest req) {
        admin.decideRecruiter(me.id(), id, body, req.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/companies")
    public PageResponse<CompanyRow> companies(@RequestParam(required = false) String q,
                                              @RequestParam(required = false) String status,
                                              @RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "20") int size) {
        return admin.companies(q, status, page, size);
    }

    @PatchMapping("/companies/{id}/status")
    public ResponseEntity<Void> companyStatus(@AuthenticationPrincipal AuthUser me, @PathVariable Long id,
                                              @Valid @RequestBody CompanyStatusChange body, HttpServletRequest req) {
        admin.changeCompanyStatus(me.id(), id, body, req.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/companies/{id}/documents")
    public List<DocumentRow> documents(@PathVariable Long id) {
        return admin.documents(id);
    }

    @GetMapping("/companies/{id}/documents/{documentId}/file")
    public ResponseEntity<byte[]> documentFile(@PathVariable Long id, @PathVariable Long documentId,
                                               @RequestParam(defaultValue = "false") boolean inline) {
        AdminService.DocumentFile f = admin.document(id, documentId);
        ContentDisposition cd = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(f.document().getOriginalFilename()).build();
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(RecruiterService.contentTypeFor(f.document().getDocumentPath())))
                .header(HttpHeaders.CONTENT_DISPOSITION, cd.toString())
                .cacheControl(CacheControl.noStore())
                .body(f.data());
    }
}
