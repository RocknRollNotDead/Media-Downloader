FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml .
COPY src ./src
RUN mvn -B package dependency:copy-dependencies

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/target/bot-1.0.0.jar bot.jar
COPY --from=build /src/target/dependency lib
CMD ["java", "-cp", "bot.jar:lib/*", "Bot"]
