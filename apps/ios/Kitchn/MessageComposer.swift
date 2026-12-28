import KitchnCore
import PhotosUI
import SwiftUI

/// Saisie d'un message : un texte, une photo, ou les deux.
struct MessageComposer: View {
  let screen: ConversationScreen
  @State private var text = ""
  @State private var photo: UploadedFile?
  @State private var picked: PhotosPickerItem?
  @State private var isPreparing = false
  @State private var isTakingPhoto = false
  @State private var isUnreadable = false

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if isUnreadable { FormError(message: "Cette photo est illisible. Choisissez-en une autre.") }
      if let photo {
        HStack {
          PhotoThumbnail(photo: photo, side: 56)
          Button("Retirer cette photo", systemImage: "xmark") { self.photo = nil }
            .labelStyle(.iconOnly)
            .tint(Color(.ink))
            .frame(minWidth: 44, minHeight: 44)
        }
      }
      HStack(alignment: .bottom, spacing: 4) {
        photoButtons
        TextField("Message", text: $text, axis: .vertical)
          .lineLimit(1...5)
          .accessibilityIdentifier("message")
          .padding(.horizontal, 14)
          .padding(.vertical, 10)
          .background(Color(.ink).opacity(0.08), in: .rect(cornerRadius: 22))
        Button("Envoyer", systemImage: "arrow.up.circle.fill", action: send)
          .labelStyle(.iconOnly)
          .font(.title)
          .tint(Color(.ink))
          .frame(minWidth: 44, minHeight: 44)
          .disabled(isEmpty || isPreparing)
      }
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .onChange(of: text) { _, new in
      let limit = ConversationScreen.maximumLength
      if new.count > limit { text = String(new.prefix(limit)) }
    }
    .onChange(of: picked) { _, item in
      guard let item else { return }
      picked = nil
      Task { await add { try? await item.loadTransferable(type: Data.self) } }
    }
    .fullScreenCover(isPresented: $isTakingPhoto) {
      Camera { image in
        isTakingPhoto = false
        guard let image else { return }
        Task { await add { image.jpegData(compressionQuality: 1) } }
      }
      .ignoresSafeArea()
    }
  }

  @ViewBuilder private var photoButtons: some View {
    if isPreparing {
      ProgressView()
        .frame(width: 44, height: 44)
        .accessibilityLabel("Préparation de la photo")
    } else {
      if UIImagePickerController.isSourceTypeAvailable(.camera) {
        Button("Prendre une photo", systemImage: "camera") { isTakingPhoto = true }
          .labelStyle(.iconOnly)
          .tint(Color(.ink))
          .frame(minWidth: 44, minHeight: 44)
      }
      PhotosPicker(selection: $picked, matching: .images) {
        Label("Choisir une photo", systemImage: "photo")
          .labelStyle(.iconOnly)
          .frame(minWidth: 44, minHeight: 44)
      }
      .tint(Color(.ink))
    }
  }

  private var isEmpty: Bool {
    photo == nil && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
  }

  private func add(_ read: @MainActor () async -> Data?) async {
    isPreparing = true
    isUnreadable = false
    defer { isPreparing = false }
    guard let data = await read(), let reduced = await reducedPhoto(data) else {
      isUnreadable = true
      return
    }
    photo = UploadedFile(jpeg: reduced)
  }

  private func send() {
    let (text, photo) = (self.text, self.photo)
    self.text = ""
    self.photo = nil
    Task { await screen.send(text: text, photo: photo) }
  }
}
