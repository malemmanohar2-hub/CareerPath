package com.campushire.leaderboard;

/** How a student is shown to others on the leaderboard: first name and the initial of the last name ("Ananya Iyer" becomes "Ananya I."). */
public final class DisplayName {

    private static final int MAX_FIRST = 24;

    private DisplayName() {}

    public static String of(String fullName) {
        if (fullName == null || fullName.isBlank()) {
            return "Student";
        }
        String[] parts = fullName.trim().split("\\s+");
        String first = parts[0].length() > MAX_FIRST ? parts[0].substring(0, MAX_FIRST) : parts[0];
        if (parts.length == 1) {
            return first;
        }
        String last = parts[parts.length - 1];
        int initial = last.codePointAt(0);
        return first + " " + new String(Character.toChars(Character.toUpperCase(initial))) + ".";
    }
}
