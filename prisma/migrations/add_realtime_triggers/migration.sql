-- Migration pour ajouter les triggers PostgreSQL LISTEN/NOTIFY
-- Ces triggers envoient des notifications en temps réel sur les changements de données

-- ============================================================================
-- Fonction générique pour notifier les changements
-- ============================================================================

CREATE OR REPLACE FUNCTION notify_data_change()
RETURNS TRIGGER AS $$
DECLARE
  notification json;
  channel text;
BEGIN
  -- Déterminer le canal selon la table
  CASE TG_TABLE_NAME
    WHEN 'notifications' THEN channel := 'notifications_channel';
    WHEN 'messages' THEN channel := 'messages_channel';
    WHEN 'delivery_orders' THEN channel := 'orders_channel';
    WHEN 'reels' THEN channel := 'reels_channel';
    WHEN 'reel_likes' THEN channel := 'reels_channel';
    WHEN 'reel_comments' THEN channel := 'reels_channel';
    WHEN 'users' THEN channel := 'users_channel';
    ELSE channel := 'general_channel';
  END CASE;

  -- Construire le payload
  IF TG_OP = 'DELETE' THEN
    notification := json_build_object(
      'operation', TG_OP,
      'table', TG_TABLE_NAME,
      'id', OLD.id,
      'timestamp', extract(epoch from now())::bigint
    );
  ELSE
    notification := json_build_object(
      'operation', TG_OP,
      'table', TG_TABLE_NAME,
      'id', NEW.id,
      'timestamp', extract(epoch from now())::bigint,
      'userId', COALESCE(NEW."userId", OLD."userId")
    );
  END IF;

  -- Envoyer la notification
  PERFORM pg_notify(channel, notification::text);

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Triggers pour les notifications
-- ============================================================================

DROP TRIGGER IF EXISTS notifications_change_trigger ON notifications;
CREATE TRIGGER notifications_change_trigger
  AFTER INSERT OR UPDATE ON notifications
  FOR EACH ROW
  EXECUTE FUNCTION notify_data_change();

-- ============================================================================
-- Triggers pour les messages
-- ============================================================================

DROP TRIGGER IF EXISTS messages_change_trigger ON messages;
CREATE TRIGGER messages_change_trigger
  AFTER INSERT ON messages
  FOR EACH ROW
  EXECUTE FUNCTION notify_data_change();

-- ============================================================================
-- Triggers pour les commandes
-- ============================================================================

DROP TRIGGER IF EXISTS orders_change_trigger ON delivery_orders;
CREATE TRIGGER orders_change_trigger
  AFTER INSERT OR UPDATE ON delivery_orders
  FOR EACH ROW
  EXECUTE FUNCTION notify_data_change();

-- ============================================================================
-- Triggers pour les reels
-- ============================================================================

DROP TRIGGER IF EXISTS reels_change_trigger ON reels;
CREATE TRIGGER reels_change_trigger
  AFTER INSERT OR UPDATE OR DELETE ON reels
  FOR EACH ROW
  EXECUTE FUNCTION notify_data_change();

DROP TRIGGER IF EXISTS reel_likes_change_trigger ON reel_likes;
CREATE TRIGGER reel_likes_change_trigger
  AFTER INSERT OR DELETE ON reel_likes
  FOR EACH ROW
  EXECUTE FUNCTION notify_data_change();

DROP TRIGGER IF EXISTS reel_comments_change_trigger ON reel_comments;
CREATE TRIGGER reel_comments_change_trigger
  AFTER INSERT ON reel_comments
  FOR EACH ROW
  EXECUTE FUNCTION notify_data_change();

-- ============================================================================
-- Triggers pour les utilisateurs (profil, follows)
-- ============================================================================

DROP TRIGGER IF EXISTS users_change_trigger ON users;
CREATE TRIGGER users_change_trigger
  AFTER UPDATE ON users
  FOR EACH ROW
  WHEN (
    OLD.name IS DISTINCT FROM NEW.name OR
    OLD.bio IS DISTINCT FROM NEW.bio OR
    OLD."profileImageKey" IS DISTINCT FROM NEW."profileImageKey"
  )
  EXECUTE FUNCTION notify_data_change();

-- ============================================================================
-- Index pour améliorer les performances des queries temps réel
-- ============================================================================

-- Index pour les notifications non lues par utilisateur
CREATE INDEX IF NOT EXISTS idx_notifications_unread 
  ON notifications("userId", "isRead", "createdAt" DESC) 
  WHERE "isRead" = false;

-- Index pour les messages récents par conversation
CREATE INDEX IF NOT EXISTS idx_messages_recent 
  ON messages("conversationId", "createdAt" DESC);

-- Index pour les commandes actives
CREATE INDEX IF NOT EXISTS idx_orders_active 
  ON delivery_orders("status", "createdAt" DESC) 
  WHERE status IN ('PENDING', 'ACCEPTED', 'AT_BUSINESS', 'IN_TRANSIT', 'ARRIVED');

-- Index pour les reels récents
CREATE INDEX IF NOT EXISTS idx_reels_recent 
  ON reels("createdAt" DESC) 
  WHERE "userId" IS NOT NULL;

-- ============================================================================
-- Fonction de nettoyage (optionnel)
-- ============================================================================

CREATE OR REPLACE FUNCTION cleanup_old_notifications()
RETURNS void AS $$
BEGIN
  -- Supprimer les notifications lues de plus de 30 jours
  DELETE FROM notifications
  WHERE "isRead" = true
    AND "readAt" < NOW() - INTERVAL '30 days';
    
  -- Log le nombre de notifications supprimées
  RAISE NOTICE 'Cleaned up old notifications';
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Commentaires pour documentation
-- ============================================================================

COMMENT ON FUNCTION notify_data_change() IS 
  'Envoie une notification PostgreSQL NOTIFY lors des changements de données. Utilisé pour le temps réel.';

COMMENT ON FUNCTION cleanup_old_notifications() IS 
  'Nettoie les anciennes notifications lues. À exécuter périodiquement via cron.';
