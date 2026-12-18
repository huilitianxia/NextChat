package xyz.a20060426.workbench

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CampusPolicyTest {
    @Test fun onlyHttpsCampusOriginsStayInTheWindow() {
        assertTrue(CampusSite.isInternal("https://20060426.xyz/#/chat"))
        assertTrue(CampusSite.isInternal("https://WWW.20060426.XYZ:443/#/chat?campus"))
        assertTrue(CampusSite.isInternal("https://one.lab.20060426.xyz/a.pdf"))
        assertTrue(CampusSite.trusted(CampusSite.START))
        assertFalse(CampusSite.trusted("https://one.lab.20060426.xyz/"))
        listOf("https://not20060426.xyz", "https://20060426.xyz.example.org", "https://user@20060426.xyz",
            "https://20060426.xyz:8843", "http://www.20060426.xyz", "file:///storage/notes",
            "intent://www.20060426.xyz", "data:text/plain,test").forEach {
            assertFalse(it, CampusSite.isInternal(it))
            assertFalse(it, CampusSite.trusted(it))
        }
    }

    @Test fun fileDialogsPreserveFormatsAndCameraIntent() {
        val types = FileTypes.filter(listOf(".PDF,.docx, .csv", ".xlsx", ".pptx", "image/*"))
        assertEquals(6, types.size)
        assertTrue(FileTypes.imageAllowed(types))
        assertFalse(FileTypes.imageAllowed(FileTypes.filter(listOf("application/pdf"))))
        assertTrue(FileTypes.imageAllowed(FileTypes.filter(emptyList())))
        assertEquals(listOf("*/*"), FileTypes.filter(listOf(".3dm,.csv")))
        assertEquals("text/csv", FileTypes.mime("数据.CSV", "application/octet-stream"))
        assertEquals("application/pdf", FileTypes.mime("课程.pdf", null))
    }

    @Test fun exportsKeepTheSuffixAndNeverUseAChildPath() {
        assertEquals("课件.pptx", FileTypes.safeName("课件.pptx", null))
        assertEquals("图像.png", FileTypes.safeName("图像", "image/png"))
        val name = FileTypes.safeName("../\\讲义\u0000:" + "报告".repeat(100) + ".xlsx", null)
        assertTrue(name.endsWith(".xlsx"))
        assertFalse(name.contains('/') || name.contains('\\') || name.contains('\u0000'))
        assertTrue(name.toByteArray().size < 255)
    }

    @Test fun backingThroughHistoryResetsTheExitWindow() {
        val back = BackExit()
        assertFalse(back.pressed(100))
        assertFalse(back.pressed(2200))
        assertTrue(back.pressed(3000))
        assertFalse(back.pressed(3001))
        back.reset()
        assertFalse(back.pressed(3050))
        assertTrue(back.pressed(5050))
    }
}
