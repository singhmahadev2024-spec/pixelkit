package com.i3mitrakosh.sutrapix

import com.i3mitrakosh.sutrapix.domain.Versions
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VersionsTest {
    @Test fun newerMinorAndPatch() {
        assertTrue(Versions.isNewer("v2.4.0", "2.3.0"))
        assertTrue(Versions.isNewer("2.3.1", "2.3.0"))
        assertTrue(Versions.isNewer("3.0.0", "2.9.9"))
    }

    @Test fun sameOrOlderIsNotNewer() {
        assertFalse(Versions.isNewer("v2.3.0", "2.3.0"))
        assertFalse(Versions.isNewer("2.2.9", "2.3.0"))
        assertFalse(Versions.isNewer("1.9.0", "2.0.0"))
    }

    @Test fun compareNumbersNotText() {
        assertTrue(Versions.isNewer("2.10.0", "2.9.0"))
    }

    @Test fun tolerantOfOddTags() {
        assertEquals(listOf(2, 3, 0), Versions.parse("V2.3.0"))
        assertFalse(Versions.isNewer("nightly", "2.3.0"))
    }
}
