#!/usr/bin/env python3
"""Neon Rush — сборка подписанного APK вручную (aapt2 + javac + d8 + apksigner).

Никакого Gradle: только build-tools и platform android.jar.
Запуск:  python build/build_apk.py
"""
import os, sys, shutil, subprocess, zipfile, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DL = os.environ.get("NR_DL", r"C:\Users\user\Documents\deepseek-harness\default-workspace\_dl")
JDK = os.path.join(DL, "jdk", "jdk-17.0.21.1+2")
BT = os.path.join(DL, "bt", "android-14")
PLATFORM = os.path.join(DL, "plat", "android-UpsideDownCake")
ANDROID_JAR = os.path.join(PLATFORM, "android.jar")

AND = os.path.join(ROOT, "android")
BUILD = os.path.join(ROOT, "build", "apk")
DIST = os.path.join(ROOT, "dist")

PKG = "com.dsh.neonrush"
MIN_SDK = "23"
TARGET_SDK = "34"
VERSION_CODE = "1"
VERSION_NAME = "1.0"


def run(cmd, **kw):
    print(">", " ".join(str(c) for c in cmd))
    p = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if p.returncode != 0:
        print(p.stdout[-4000:])
        print(p.stderr[-4000:])
        raise SystemExit("FAILED (%d): %s" % (p.returncode, cmd[0]))
    if p.stdout.strip():
        print(p.stdout.strip()[-1500:])
    return p


def main():
    for p in (JDK, BT, PLATFORM, ANDROID_JAR):
        if not os.path.exists(p):
            sys.exit("Не найден компонент SDK: %s" % p)

    env = dict(os.environ)
    env["JAVA_HOME"] = JDK
    env["PATH"] = os.path.join(JDK, "bin") + os.pathsep + BT + os.pathsep + env.get("PATH", "")

    if os.path.isdir(BUILD):
        shutil.rmtree(BUILD)
    os.makedirs(BUILD)
    os.makedirs(DIST, exist_ok=True)

    # 1. один HTML-файл + иконки
    run([sys.executable, os.path.join(ROOT, "build", "build_single.py")])
    run([sys.executable, os.path.join(ROOT, "build", "make_icon.py")])

    assets = os.path.join(AND, "assets")
    os.makedirs(assets, exist_ok=True)
    shutil.copyfile(os.path.join(DIST, "NeonRush.html"), os.path.join(assets, "index.html"))

    aapt2 = os.path.join(BT, "aapt2.exe")
    javac = os.path.join(JDK, "bin", "javac.exe")
    java = os.path.join(JDK, "bin", "java.exe")
    keytool = os.path.join(JDK, "bin", "keytool.exe")
    zipalign = os.path.join(BT, "zipalign.exe")
    apksigner = os.path.join(BT, "apksigner.bat")

    compiled = os.path.join(BUILD, "compiled.zip")
    unsigned = os.path.join(BUILD, "unsigned.apk")
    gen = os.path.join(BUILD, "gen")
    classes = os.path.join(BUILD, "classes")
    dex = os.path.join(BUILD, "dex")

    # 2. ресурсы
    run([aapt2, "compile", "--dir", os.path.join(AND, "res"), "-o", compiled], env=env)

    # 3. манифест + ресурсы -> apk
    run([aapt2, "link", "-o", unsigned,
         "-I", ANDROID_JAR,
         "--manifest", os.path.join(AND, "AndroidManifest.xml"),
         "-R", compiled,
         "--java", gen,
         "--min-sdk-version", MIN_SDK,
         "--target-sdk-version", TARGET_SDK,
         "--version-code", VERSION_CODE,
         "--version-name", VERSION_NAME,
         "--auto-add-overlay"], env=env)

    # 4. java -> class
    sources = [os.path.join(gen, PKG.replace(".", os.sep), "R.java"),
               os.path.join(AND, "src", PKG.replace(".", os.sep), "MainActivity.java")]
    run([javac, "-encoding", "UTF-8", "-source", "11", "-target", "11",
         "-classpath", ANDROID_JAR, "-d", classes] + sources, env=env)

    # 5. class -> dex
    os.makedirs(dex)
    class_files = glob.glob(os.path.join(classes, "**", "*.class"), recursive=True)
    run([java, "-cp", os.path.join(BT, "lib", "d8.jar"), "com.android.tools.r8.D8",
         "--release", "--min-api", MIN_SDK, "--lib", ANDROID_JAR,
         "--output", dex] + class_files, env=env)

    # 6. вкладываем dex и assets в apk без пережатия уже существующих записей
    dex_path = os.path.join(dex, "classes.dex")
    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_STORED) as z:
        z.write(dex_path, "classes.dex")
        z.write(os.path.join(assets, "index.html"), "assets/index.html")

    # 7. выравнивание + подпись
    aligned = os.path.join(BUILD, "aligned.apk")
    run([zipalign, "-f", "-p", "4", unsigned, aligned], env=env)

    ks = os.path.join(ROOT, "build", "debug.keystore")
    if not os.path.exists(ks):
        run([keytool, "-genkeypair", "-keystore", ks, "-alias", "androiddebugkey",
             "-storepass", "android", "-keypass", "android", "-keyalg", "RSA",
             "-keysize", "2048", "-validity", "12000",
             "-dname", "CN=Android Debug,O=Android,C=US"], env=env)

    out_apk = os.path.join(DIST, "NeonRush.apk")
    if os.path.exists(out_apk):
        os.remove(out_apk)
    run([apksigner, "sign", "--ks", ks, "--ks-pass", "pass:android",
         "--key-pass", "pass:android", "--ks-key-alias", "androiddebugkey",
         "--v1-signing-enabled", "true", "--v2-signing-enabled", "true",
         "--out", out_apk, aligned], env=env)

    run([apksigner, "verify", "--verbose", "--print-certs", out_apk], env=env)
    run([aapt2, "dump", "badging", out_apk], env=env)

    print("\n=== READY:", out_apk, round(os.path.getsize(out_apk) / 1024, 1), "KB")


if __name__ == "__main__":
    main()
