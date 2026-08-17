-- AlterTable
ALTER TABLE "users" ADD COLUMN "capsules_json" JSONB NOT NULL DEFAULT '{"activeSlotIndex":0,"slots":[{"slotIndex":0,"modelId":"capsule_default"},{"slotIndex":1,"modelId":"capsule_red"},{"slotIndex":2,"modelId":"capsule_blue"},{"slotIndex":3,"modelId":"capsule_green"}]}';
