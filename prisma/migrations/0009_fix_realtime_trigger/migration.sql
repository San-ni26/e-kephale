-- Correctif du trigger générique de notifications PostgreSQL.
--
-- La fonction `notify_data_change()` référençait directement NEW."userId" et
-- OLD."userId" sur toutes les tables déclencheuses. Or `messages` (ainsi que
-- `delivery_orders` et `users`) n'a pas de colonne `userId` : chaque insertion
-- échouait avec « column (not available) does not exist ».
--
-- On lit désormais les champs via `to_jsonb(...)`, qui ne référence aucune
-- colonne absente de la table concernée.

CREATE OR REPLACE FUNCTION notify_data_change()
RETURNS TRIGGER AS $$
DECLARE
  notification json;
  channel text;
  row_data jsonb;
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

  -- Construire le payload sans accès statique à une colonne spécifique
  IF TG_OP = 'DELETE' THEN
    row_data := to_jsonb(OLD);
    notification := json_build_object(
      'operation', TG_OP,
      'table', TG_TABLE_NAME,
      'id', row_data->>'id',
      'timestamp', extract(epoch from now())::bigint,
      'userId', COALESCE(row_data->>'userId', row_data->>'senderId')
    );
  ELSE
    row_data := to_jsonb(NEW);
    notification := json_build_object(
      'operation', TG_OP,
      'table', TG_TABLE_NAME,
      'id', row_data->>'id',
      'timestamp', extract(epoch from now())::bigint,
      'userId', COALESCE(row_data->>'userId', row_data->>'senderId')
    );
  END IF;

  PERFORM pg_notify(channel, notification::text);

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
