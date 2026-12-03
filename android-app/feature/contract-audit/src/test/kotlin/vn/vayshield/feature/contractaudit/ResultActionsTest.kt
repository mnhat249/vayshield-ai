package vn.vayshield.feature.contractaudit

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** EC-UX-NoDeadEnds (File 5 §1.1, §2.1): mọi màu kết quả đều kèm hành động tiếp theo đúng màu. */
class ResultActionsTest {

    @Test
    fun `EC-UX-NoDeadEnds every verdict color has at least one action`() {
        VerdictColor.values().forEach { color ->
            assertTrue("$color phải có hành động", actionsFor(color).isNotEmpty())
        }
    }

    @Test
    fun `EC-UX-NoDeadEnds red primary is stop transaction, has emergency, no arm shield`() {
        val actions = actionsFor(VerdictColor.RED)
        assertTrue(actions.size >= 2)
        assertEquals(ResultActionKind.STOP_TRANSACTION, actions.first().kind)
        assertTrue(actions.first().primary)
        assertTrue(actions.any { it.kind == ResultActionKind.OPEN_EMERGENCY })
        assertFalse(actions.any { it.kind == ResultActionKind.ARM_SHIELD })
    }

    @Test
    fun `EC-UX-NoDeadEnds yellow primary is arm shield and has recalculate`() {
        val actions = actionsFor(VerdictColor.YELLOW)
        assertEquals(ResultActionKind.ARM_SHIELD, actions.first().kind)
        assertTrue(actions.first().primary)
        assertTrue(actions.any { it.kind == ResultActionKind.RECALCULATE })
    }

    @Test
    fun `EC-UX-NoDeadEnds green primary is arm shield`() {
        val actions = actionsFor(VerdictColor.GREEN)
        assertEquals(ResultActionKind.ARM_SHIELD, actions.first().kind)
        assertTrue(actions.first().primary)
    }

    @Test
    fun `action constants match the shared contract`() {
        assertEquals("vn.vayshield.action.ARM_SHIELD", ContractAuditActions.ACTION_ARM_SHIELD)
        assertEquals("vn.vayshield.action.OPEN_EMERGENCY", ContractAuditActions.ACTION_OPEN_EMERGENCY)
        assertEquals("source", ContractAuditActions.EXTRA_SHIELD_SOURCE)
    }
}
