package vn.vayshield.feature.contractaudit

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** EC-UX-NoDeadEnds (File 5 §1.1): mọi màu kết quả đều kèm hành động tiếp theo. */
class ResultActionsTest {

    @Test
    fun `EC-UX-NoDeadEnds every verdict color has at least one action`() {
        VerdictColor.values().forEach { color ->
            assertTrue("$color phải có hành động", actionsFor(color).isNotEmpty())
        }
    }

    @Test
    fun `EC-UX-NoDeadEnds red has arm shield primary plus a secondary action`() {
        val actions = actionsFor(VerdictColor.RED)
        assertTrue(actions.size >= 2)
        assertEquals(ResultActionKind.ARM_SHIELD, actions.first().kind)
        assertTrue(actions.first().primary)
        assertTrue(actions.any { it.kind == ResultActionKind.CALL_HOTLINE })
    }

    @Test
    fun `EC-UX-NoDeadEnds yellow offers recalculate and green offers arm shield`() {
        assertTrue(actionsFor(VerdictColor.YELLOW).any { it.kind == ResultActionKind.RECALCULATE })
        assertTrue(actionsFor(VerdictColor.GREEN).any { it.kind == ResultActionKind.ARM_SHIELD })
    }

    @Test
    fun `arm shield action constants match the shared contract`() {
        assertEquals("vn.vayshield.action.ARM_SHIELD", ContractAuditActions.ACTION_ARM_SHIELD)
        assertEquals("source", ContractAuditActions.EXTRA_SHIELD_SOURCE)
    }
}
