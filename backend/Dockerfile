# syntax=docker/dockerfile:1
#
# CampusHire backend (Spring Boot 3.3, Java 21).
# Build context: ./backend   (docker compose does this for you)
#
# Stage 1 builds the fat jar, stage 2 is a small runtime image that runs it as a non-root user.

# ---------- Stage 1: build ----------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build

# Copy only pom.xml first so the dependency download layer is cached until the pom changes.
COPY pom.xml ./
RUN mvn -B -q dependency:go-offline

COPY src ./src
RUN mvn -B -DskipTests package

# ---------- Stage 2: runtime ----------
FROM eclipse-temurin:21-jre

# curl is used by the HEALTHCHECK below (installed explicitly because the base image is not guaranteed to ship it).
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

# Non-root user with a fixed uid/gid (10001 avoids clashing with users that already exist in the base image).
RUN groupadd --system --gid 10001 campushire \
    && useradd --system --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin campushire

# Uploaded resumes/photos/documents live here. docker-compose mounts a named volume on this path;
# creating and chowning it in the image means a brand-new volume starts out writable by the app user.
RUN mkdir -p /data/storage && chown -R campushire:campushire /data/storage

WORKDIR /app
COPY --from=build /build/target/campushire-backend-*.jar /app/app.jar

# Container-aware memory by default (heap = 75% of the container memory limit). Override with JAVA_OPTS.
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError" \
    STORAGE_ROOT=/data/storage \
    SPRING_PROFILES_ACTIVE=prod

USER campushire:campushire
EXPOSE 8085

# /actuator/health is public in the app and returns only {"status":"UP"} in the prod profile.
# start-period is generous: the first start runs the Flyway migrations.
HEALTHCHECK --interval=15s --timeout=5s --start-period=90s --retries=5 \
    CMD curl -fsS -o /dev/null http://127.0.0.1:8085/actuator/health || exit 1

# "exec" makes java PID 1 so docker stop delivers SIGTERM and Spring shuts down gracefully.
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar /app/app.jar"]
