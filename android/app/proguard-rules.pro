# Keep Kotlin serialization metadata and generated serializers for R8 full mode.
-keepattributes *Annotation*, InnerClasses, Signature, Exceptions, EnclosingMethod

-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
-dontwarn kotlinx.serialization.**

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.knightscope.mobile.**$$serializer { *; }
-keepclassmembers class com.knightscope.mobile.** {
    *** Companion;
}
-keepclasseswithmembers class com.knightscope.mobile.** {
    kotlinx.serialization.KSerializer serializer(...);
}
