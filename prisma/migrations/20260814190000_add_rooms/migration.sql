-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "host_user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "max_players" INTEGER NOT NULL,
    "current_players" INTEGER NOT NULL DEFAULT 1,
    "password_hash" TEXT,
    "host_address" TEXT NOT NULL,
    "host_port" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_heartbeat_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rooms_status_last_heartbeat_at_idx" ON "rooms"("status", "last_heartbeat_at");

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
