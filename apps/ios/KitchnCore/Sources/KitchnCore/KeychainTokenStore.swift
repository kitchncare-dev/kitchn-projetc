#if canImport(Security)
  import Foundation
  import Security

  /// Jeton de renouvellement dans le trousseau : lisible par cette application seulement, sur cet appareil seulement
  /// (ni sauvegarde, ni iCloud), une fois le téléphone déverrouillé au moins une fois depuis son démarrage.
  public struct KeychainTokenStore: RefreshTokenStore {
    private let service: String

    public init(service: String) {
      self.service = service
    }

    private var query: [String: Any] {
      [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: service,
        kSecAttrAccount as String: "refresh-token",
      ]
    }

    public func read() -> String? {
      var item: CFTypeRef?
      let options: [String: Any] = [kSecReturnData as String: true]
      let search = query.merging(options) { _, new in new }
      guard SecItemCopyMatching(search as CFDictionary, &item) == errSecSuccess,
        let data = item as? Data
      else { return nil }
      return String(data: data, encoding: .utf8)
    }

    public func save(_ token: String) {
      let values: [String: Any] = [
        kSecValueData as String: Data(token.utf8),
        kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
      ]
      let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
      if status == errSecItemNotFound {
        SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil)
      }
    }

    public func delete() {
      SecItemDelete(query as CFDictionary)
    }
  }
#endif
