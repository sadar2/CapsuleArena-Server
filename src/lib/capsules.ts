import type { CapsulesInput } from "../schemas/profile.schemas.js";


// ------------------------------------------------------------
// ESTADO POR DEFECTO DEL ARMARIO
// ------------------------------------------------------------
//
// Coincide con CapsuleModelCatalog de Unity
// (Standard / Red / Blue / Green).
//

export const DEFAULT_CAPSULES: CapsulesInput = {
    activeSlotIndex: 0,
    slots: [
        { slotIndex: 0, modelId: "capsule_default" },
        { slotIndex: 1, modelId: "capsule_red" },
        { slotIndex: 2, modelId: "capsule_blue" },
        { slotIndex: 3, modelId: "capsule_green" }
    ]
};


export type PublicCapsules = CapsulesInput;


export function normalizeCapsules(
    raw: unknown
): PublicCapsules {

    if (
        raw === null ||
        raw === undefined ||
        typeof raw !== "object" ||
        Array.isArray(raw)
    ) {
        return DEFAULT_CAPSULES;
    }

    const record = raw as {
        activeSlotIndex?: unknown;
        slots?: unknown;
    };

    const activeSlotIndex =
        typeof record.activeSlotIndex === "number" &&
        Number.isInteger(record.activeSlotIndex) &&
        record.activeSlotIndex >= 0 &&
        record.activeSlotIndex <= 3
            ? record.activeSlotIndex
            : 0;

    if (!Array.isArray(record.slots) || record.slots.length !== 4) {
        return {
            ...DEFAULT_CAPSULES,
            activeSlotIndex
        };
    }

    const slots: PublicCapsules["slots"] = [];

    for (let i = 0; i < 4; i++) {
        const slot = record.slots[i];

        if (
            slot === null ||
            slot === undefined ||
            typeof slot !== "object" ||
            Array.isArray(slot)
        ) {
            return {
                ...DEFAULT_CAPSULES,
                activeSlotIndex
            };
        }

        const slotRecord = slot as {
            slotIndex?: unknown;
            modelId?: unknown;
        };

        const slotIndex =
            typeof slotRecord.slotIndex === "number"
                ? slotRecord.slotIndex
                : i;

        const modelId =
            typeof slotRecord.modelId === "string"
                ? slotRecord.modelId
                : DEFAULT_CAPSULES.slots[i].modelId;

        const allowed = DEFAULT_CAPSULES.slots.some(
            (starter) => starter.modelId === modelId
        );

        slots.push({
            slotIndex,
            modelId: allowed
                ? modelId as PublicCapsules["slots"][number]["modelId"]
                : DEFAULT_CAPSULES.slots[i].modelId
        });
    }

    return {
        activeSlotIndex,
        slots
    };
}
