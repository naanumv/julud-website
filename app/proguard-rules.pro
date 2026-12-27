# MV SMS keeps the names R8 can't see are used.
# Line numbers stay readable in crash reports.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
# Enums are saved by name (message states, chat alert modes); keep their names exactly.
-keepclassmembers enum com.naanumv.sms.** { *; }
