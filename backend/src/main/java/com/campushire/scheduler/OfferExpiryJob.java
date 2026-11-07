package com.campushire.scheduler;

import com.campushire.service.OfferService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Every 15 minutes: offers whose valid-until time has passed become EXPIRED, and the student and company are told. */
@Component
@RequiredArgsConstructor
@Slf4j
public class OfferExpiryJob {

    private final OfferService offers;

    @Scheduled(initialDelayString = "${campushire.offers.expiry-initial-delay-ms:120000}",
            fixedDelayString = "${campushire.offers.expiry-interval-ms:900000}")
    public void run() {
        try {
            int expired = offers.expireDue();
            if (expired > 0) {
                log.info("Expired {} unanswered offer(s)", expired);
            }
        } catch (RuntimeException e) {
            log.warn("Offer expiry run failed: {}", e.getClass().getSimpleName());
        }
    }
}
