package com.campushire.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.campushire.config.AppProperties;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ServiceHelpersTest {

    @Test
    void safeFilenameStripsPathsAndOddCharacters() {
        assertEquals("passwd_script_.pdf", ResumeService.safeFilename("../../etc/passwd<script>"));
        assertEquals("cv.pdf", ResumeService.safeFilename("C:\\Users\\me\\cv.pdf"));
        assertEquals("resume.pdf", ResumeService.safeFilename(null));
        assertEquals("resume.pdf", ResumeService.safeFilename("   "));
        assertTrue(ResumeService.safeFilename("a".repeat(500)).length() <= 120);
        assertTrue(ResumeService.safeFilename("notes.txt").endsWith(".pdf"));
    }

    @Test
    void imageTypeIsDetectedFromBytesNotFromNames() {
        assertEquals("png", ProfileService.detectImageExtension(new byte[] {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10}));
        assertEquals("jpg", ProfileService.detectImageExtension(new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0}));
        byte[] webp = "RIFF1234WEBPVP8 ".getBytes();
        assertEquals("webp", ProfileService.detectImageExtension(webp));
        assertNull(ProfileService.detectImageExtension("<svg/>".getBytes()));
        assertNull(ProfileService.detectImageExtension("GIF89a".getBytes()));
        assertNull(ProfileService.detectImageExtension(new byte[0]));
    }

    @Test
    void techStackListIsNormalised() {
        assertEquals("Java, Spring Boot, MySQL", PortfolioService.normalizeList("Java,  Spring Boot ,, MySQL, Java"));
        assertEquals("", PortfolioService.normalizeList(" , ,"));
    }

    @Test
    void documentHelpersDetectTypesAndSanitiseNames() {
        byte[] pdf = "%PDF-1.4 x".getBytes();
        byte[] png = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};
        assertEquals("pdf", RecruiterService.detectDocumentExtension(pdf));
        assertEquals("png", RecruiterService.detectDocumentExtension(png));
        assertNull(RecruiterService.detectDocumentExtension("hello".getBytes()));
        assertNull(RecruiterService.detectDocumentExtension("RIFF1234WEBPVP8 ".getBytes())); // webp is not an accepted document type
        assertEquals("cert.pdf", RecruiterService.displayName("cert.pdf", "pdf"));
        assertEquals("passwd.pdf", RecruiterService.displayName("../../etc/passwd", "pdf"));
        assertEquals("id.png", RecruiterService.displayName("C:\\scans\\id.jpeg", "png"));
        assertEquals("document.pdf", RecruiterService.displayName(null, "pdf"));
        assertEquals("application/pdf", RecruiterService.contentTypeFor("company-docs/1/x.pdf"));
        assertEquals("image/png", RecruiterService.contentTypeFor("company-docs/1/x.png"));
        assertEquals("image/jpeg", RecruiterService.contentTypeFor("company-docs/1/x.jpg"));
    }

    @Test
    void blankStringsBecomeNull() {
        assertNull(ProfileService.blankToNull("   "));
        assertNull(ProfileService.blankToNull(null));
        assertEquals("x", ProfileService.blankToNull("  x "));
    }

    @Test
    void fileStorageStoresReadsDeletesAndBlocksTraversal(@TempDir Path dir) throws Exception {
        FileStorageService storage = new FileStorageService(
                new AppProperties(null, new AppProperties.Storage(dir.toString()), null, null, null, null, null, null));
        storage.init();

        String key = storage.store("resumes/7", "hello".getBytes(), "pdf");
        assertTrue(key.startsWith("resumes/7/") && key.endsWith(".pdf"));
        assertTrue(Files.exists(dir.resolve(key)));
        assertEquals("hello", new String(storage.read(key)));

        assertThrows(IllegalArgumentException.class, () -> storage.read("../outside.txt"));
        assertThrows(IllegalArgumentException.class, () -> storage.store("../escape", "x".getBytes(), "pdf"));
        assertThrows(IllegalArgumentException.class, () -> storage.store("ok", "x".getBytes(), "p/df"));

        storage.deleteQuietly(key);
        assertFalse(Files.exists(dir.resolve(key)));
        storage.deleteQuietly(null); // must not throw
    }
}
