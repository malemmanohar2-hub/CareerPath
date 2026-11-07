package com.campushire.service;

import com.campushire.config.AppProperties;
import com.campushire.exception.ApiException;
import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * Private file storage on local disk, outside any web root. Files are reachable only through controllers that
 * check ownership/authorisation first. Names on disk are random, so user input never becomes a path.
 */
@Service
@Slf4j
public class FileStorageService {

    private final Path root;

    public FileStorageService(AppProperties props) {
        this.root = Paths.get(props.storage().root()).toAbsolutePath().normalize();
    }

    @PostConstruct
    void init() throws IOException {
        Files.createDirectories(root);
    }

    /** Stores bytes under {folder}/{random}.{ext} and returns the storage key. ext must be a known safe extension. */
    public String store(String folder, byte[] data, String ext) {
        if (!folder.matches("[a-z0-9/_-]+") || !ext.matches("[a-z0-9]{2,5}")) {
            throw new IllegalArgumentException("unsafe storage location");
        }
        String key = folder + "/" + UUID.randomUUID() + "." + ext;
        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, data, StandardOpenOption.CREATE_NEW);
        } catch (IOException e) {
            throw new IllegalStateException("Could not store file", e);
        }
        return key;
    }

    public byte[] read(String key) {
        try {
            return Files.readAllBytes(resolve(key));
        } catch (IOException e) {
            throw ApiException.notFound("File not found.");
        }
    }

    public void deleteQuietly(String key) {
        if (key == null) {
            return;
        }
        try {
            Files.deleteIfExists(resolve(key));
        } catch (IOException e) {
            log.warn("Could not delete stored file {}", key);
        }
    }

    /** Blocks path traversal: the resolved path must stay inside the storage root. */
    private Path resolve(String key) {
        Path p = root.resolve(key).normalize();
        if (!p.startsWith(root)) {
            throw new IllegalArgumentException("path escapes storage root");
        }
        return p;
    }
}
