package com.campushire.controller;

import com.campushire.dto.AdminDtos.PageResponse;
import com.campushire.dto.OfferDtos.CreateRequest;
import com.campushire.dto.OfferDtos.OfferView;
import com.campushire.dto.OfferDtos.RespondRequest;
import com.campushire.dto.OfferDtos.UpdateRequest;
import com.campushire.entity.enums.RoleName;
import com.campushire.security.AuthUser;
import com.campushire.service.OfferService;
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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Offers for the three roles. The URL rules in SecurityConfig restrict each prefix to its role. */
@RestController
@RequiredArgsConstructor
public class OfferController {

    private final OfferService offers;

    // ---- recruiter

    @PostMapping("/api/recruiters/offers")
    @ResponseStatus(HttpStatus.CREATED)
    public OfferView create(@AuthenticationPrincipal AuthUser u, @Valid @RequestBody CreateRequest body) {
        return offers.create(u.id(), body);
    }

    @GetMapping("/api/recruiters/offers")
    public PageResponse<OfferView> recruiterList(@AuthenticationPrincipal AuthUser u, @RequestParam(required = false) String status,
                                                 @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return offers.forRecruiter(u.id(), status, page, size);
    }

    @PutMapping("/api/recruiters/offers/{id}")
    public OfferView update(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody UpdateRequest body) {
        return offers.update(u.id(), id, body);
    }

    @PostMapping("/api/recruiters/offers/{id}/publish")
    public OfferView publish(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return offers.publish(u.id(), id);
    }

    @PostMapping("/api/recruiters/offers/{id}/withdraw")
    public OfferView withdraw(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return offers.withdraw(u.id(), id);
    }

    @GetMapping("/api/recruiters/offers/{id}/summary")
    public ResponseEntity<byte[]> recruiterSummary(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return pdf(offers.summaryPdf(u.id(), RoleName.RECRUITER, id), id);
    }

    // ---- student

    @GetMapping("/api/students/offers")
    public List<OfferView> studentList(@AuthenticationPrincipal AuthUser u) {
        return offers.forStudent(u.id());
    }

    @PostMapping("/api/students/offers/{id}/respond")
    public OfferView respond(@AuthenticationPrincipal AuthUser u, @PathVariable Long id, @Valid @RequestBody RespondRequest body) {
        return offers.respond(u.id(), id, body.accept());
    }

    @GetMapping("/api/students/offers/{id}/summary")
    public ResponseEntity<byte[]> studentSummary(@AuthenticationPrincipal AuthUser u, @PathVariable Long id) {
        return pdf(offers.summaryPdf(u.id(), RoleName.STUDENT, id), id);
    }

    // ---- placement office (read only)

    @GetMapping("/api/admin/offers")
    public PageResponse<OfferView> adminList(@RequestParam(required = false) String status, @RequestParam(required = false) String q,
                                             @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return offers.forAdmin(status, q, page, size);
    }

    private static ResponseEntity<byte[]> pdf(byte[] data, Long id) {
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename("offer-summary-" + id + ".pdf").build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .cacheControl(CacheControl.noStore())
                .body(data);
    }
}
