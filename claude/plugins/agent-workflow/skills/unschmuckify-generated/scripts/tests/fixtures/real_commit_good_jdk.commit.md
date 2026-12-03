brew(java): pin temurin@17 alongside latest temurin for Android Gradle Plugin

Only `cask "temurin"` was bundled, which on a fresh machine resolved to
JDK 25. AGP 8.x targets JDK 17 and Gradle 8.9 does not support JDK 22+, so
`./gradlew :app:assembleDebug` failed before any task ran.

Adds `cask "temurin@17"` so a fresh Mac bootstrap installs both the
current LTS and JDK 17, and updates profile/java.sh's stale JDK 11 default
to a fallback chain that prefers JDK 17, then 21, then 11.

Verified locally:

    JAVA_HOME=~/jdks/temurin-17.jdk/Contents/Home ./gradlew :app:assembleDebug
    BUILD SUCCESSFUL in 48s
