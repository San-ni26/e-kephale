/** Types partagés entre les routes API et les composants clients. */

export type Role = "USER" | "ADMIN";
export type DeliveryBilling = "AUTOMATIC" | "MANUAL";
export type OrderStatus =
  | "PENDING"
  | "ACCEPTED"
  | "AT_BUSINESS"
  | "IN_TRANSIT"
  | "ARRIVED"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED";

export interface AuthUser {
  id: string;
  name: string | null;
  email: string;
  phone: string;
  role: Role;
  bio: string | null;
  profileImageUrl: string | null;
  createdAt: string;
}

export interface ReelProduct {
  id: string;
  name: string;
  price: number;
  business: { id: string; name: string };
}

export interface FeedReel {
  id: string;
  caption: string | null;
  location: string | null;
  videoUrl: string;
  /** Miniature (poster) statique ou servie par l'API pour affichage rapide. */
  posterUrl: string | null;
  mimeType: string;
  createdAt: string;
  author: { id: string; name: string; profileImageUrl: string | null };
  likeCount: number;
  commentCount: number;
  liked: boolean;
  isOwner: boolean;
  product: ReelProduct | null;
}

export interface ProfileSummaryUser {
  id: string;
  name: string;
  profileImageUrl: string | null;
  isFollowing: boolean;
}

export interface ProfileBusinessSummary {
  id: string;
  name: string;
  category: string;
  profileImageUrl: string | null;
  productCount: number;
}

export interface ProfileData {
  user: {
    id: string;
    name: string | null;
    email: string;
    phone: string;
    bio: string | null;
    createdAt: string;
    profileImageUrl: string | null;
  };
  stats: {
    followers: number;
    following: number;
    likes: number;
    reels: number;
    shopReels: number;
  };
  reels: FeedReel[];
  shopReels: FeedReel[];
  likedReels: FeedReel[];
  businesses: ProfileBusinessSummary[];
  followers: ProfileSummaryUser[];
  following: ProfileSummaryUser[];
}

export interface ReelComment {
  id: string;
  content: string;
  createdAt: string;
  author: { id: string; name: string };
  isOwner: boolean;
}

export interface Business {
  id: string;
  name: string;
  category: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  latitude: number;
  longitude: number;
  rating: number | null;
  ownerId: string | null;
  canChat: boolean;
  isActive?: boolean;
  deliveryBilling: DeliveryBilling;
  deliveryBaseFee: number;
  deliveryFeePerKm: number;
  /** URL de la photo de profil de la boutique (servie par l'API authentifiée). */
  profileImageUrl?: string | null;
  /** URL de la bannière de la boutique (servie par l'API authentifiée). */
  coverImageUrl?: string | null;
}

export interface ProductSummary {
  id: string;
  businessId: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  isAvailable: boolean;
  /** URLs des visuels du produit (première = visuel principal). */
  imageUrls: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OwnedProduct extends ProductSummary {
  business: { id: string; name: string };
}

export interface BusinessShop extends Omit<Business, "canChat"> {
  products: ProductSummary[];
  canChat: boolean;
  isOwner: boolean;
}

export interface DelivererEntry {
  id: string;
  businessId: string;
  userId: string | null;
  name: string;
  phone: string;
  matricule: string;
  linked: boolean;
  createdAt: string;
}

export interface DeliveryBusinessLink {
  delivererId: string;
  businessId: string;
  businessName: string;
  businessCategory: string;
  businessAddress: string | null;
  businessCity: string | null;
  matricule: string;
}

export interface DeliveryProfileView {
  id: string;
  userId: string;
  vehicle: string | null;
  createdAt: string;
  businesses: DeliveryBusinessLink[];
  isIndependent: boolean;
}

export interface OrderItemView {
  id: string;
  productId: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface OrderViewer {
  isCustomer: boolean;
  isOwner: boolean;
  isDeliverer: boolean;
  canAccept: boolean;
  canCancel: boolean;
  canRelease: boolean;
}

export interface OrderBusinessView {
  id: string;
  name: string;
  category: string;
  address: string | null;
  city: string | null;
  phone: string | null;
  latitude: number;
  longitude: number;
  ownerId: string | null;
}

export interface OrderView {
  id: string;
  reference: string;
  status: OrderStatus;
  deliveryBilling: DeliveryBilling;
  subtotal: number;
  deliveryFee: number | null;
  total: number;
  deliveryAddress: string;
  deliveryCity: string | null;
  deliveryPhone: string | null;
  deliveryNote: string | null;
  deliveryLatitude: number;
  deliveryLongitude: number;
  distanceKm: number;
  delivererLatitude: number | null;
  delivererLongitude: number | null;
  delivererLocationAt: string | null;
  createdAt: string;
  acceptedAt: string | null;
  atBusinessAt: string | null;
  inTransitAt: string | null;
  arrivedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  business: OrderBusinessView;
  customer: { id: string; name: string; phone: string | null };
  deliverer: { id: string; name: string; phone: string | null } | null;
  items: OrderItemView[];
  viewer: OrderViewer;
}

export interface CommerceBusinessSummary {
  id: string;
  name: string;
  category: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  latitude: number;
  longitude: number;
  rating: number | null;
  isActive: boolean;
  deliveryBilling: DeliveryBilling;
  deliveryBaseFee: number;
  deliveryFeePerKm: number;
  profileImageUrl: string | null;
  coverImageUrl: string | null;
  productCount: number;
  delivererCount: number;
  pendingOrderCount: number;
  activeOrderCount: number;
}

export interface CommerceBusinessDetail {
  business: Omit<
    CommerceBusinessSummary,
    "productCount" | "delivererCount" | "pendingOrderCount" | "activeOrderCount"
  >;
  products: ProductSummary[];
  deliverers: DelivererEntry[];
  orders: OrderView[];
}

export interface ConversationParticipant {
  id: string;
  name: string;
  phone?: string | null;
}

/** Compte utilisateur trouvé lors d'une recherche par numéro de téléphone. */
export interface UserSearchResult {
  id: string;
  name: string;
  phone: string;
}

export type MessageKind = "TEXT" | "IMAGE" | "VIDEO" | "AUDIO";

export interface ConversationBusiness {
  id: string;
  name: string;
  category: string;
  phone: string | null;
}

export interface ConversationSummary {
  id: string;
  business: ConversationBusiness | null;
  /** Vrai quand l'utilisateur connecté est le propriétaire de la boutique. */
  isBusinessOwner: boolean;
  other: ConversationParticipant | null;
  lastMessage: {
    id: string;
    content: string;
    kind: MessageKind;
    senderId: string;
    createdAt: string;
  } | null;
  unreadCount: number;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  content: string;
  kind: MessageKind;
  mediaUrl: string | null;
  /** Miniature (poster) d'une vidéo envoyée, servie par l'API. */
  posterUrl: string | null;
  mimeType: string | null;
  mediaSize: number | null;
  createdAt: string;
  sender: ConversationParticipant;
  isMine: boolean;
}

export interface ConversationThreadInfo {
  id: string;
  business: ConversationBusiness | null;
  /** Vrai quand l'utilisateur connecté est le propriétaire de la boutique. */
  isBusinessOwner: boolean;
  other: ConversationParticipant | null;
}
