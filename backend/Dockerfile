FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B clean package -DskipTests

FROM eclipse-temurin:25-jre
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
# Deno нужен yt-dlp для YouTube
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno
WORKDIR /app
RUN mkdir -p bin/ytdlp/linux \
    && SUFFIX=$([ "$TARGETARCH" = "arm64" ] && echo "_aarch64" || echo "") \
    && curl -fL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux${SUFFIX}" -o bin/ytdlp/linux/yt-dlp \
    && chmod +x bin/ytdlp/linux/yt-dlp
COPY --from=build /src/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
