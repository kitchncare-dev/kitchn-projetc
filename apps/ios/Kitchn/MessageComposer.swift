import KitchnCore
import PhotosUI
import SwiftUI

/// Saisie d'un message : un texte, une photo ou une vidéo, ou les deux.
struct MessageComposer: View {
  /// Porte le brouillon : la saisie n'est pas perdue avec cette vue
  @Bindable var screen: ConversationScreen
  @State private var picked: PhotosPickerItem?
  @State private var isPreparing = false
  @State private var isTakingPhoto = false
  /// Média refusé avant l'envoi : la raison
  @State private var refusal: String?

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let refusal { FormError(message: refusal) }
      if let attachment = screen.draft.attachment {
        HStack {
          AttachmentThumbnail(attachment: attachment, side: 56)
          Button("Retirer", systemImage: "xmark") {
            screen.draft.attachment = nil
            screen.draft.notice = nil
          }
          .labelStyle(.iconOnly)
          .tint(Color(.ink))
          .frame(minWidth: 44, minHeight: 44)
        }
        if let notice = screen.draft.notice { ShorteningNotice(text: notice) }
      }
      HStack(alignment: .bottom, spacing: 4) {
        mediaButtons
        TextField("Message", text: $screen.draft.text, axis: .vertical)
          .lineLimit(1...5)
          .accessibilityIdentifier("message")
          .padding(.horizontal, 14)
          .padding(.vertical, 11)
          .panel(Color(.fieldLine))
        Button(action: send) {
          Image(systemName: "arrow.up")
            .fontWeight(.semibold)
            .foregroundStyle(Color(.paper))
            .frame(width: 44, height: 44)
            .background(Color(.ink), in: .rect(cornerRadius: .panelCorner))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Envoyer")
        .disabled(isEmpty || isPreparing)
        .opacity(isEmpty || isPreparing ? 0.4 : 1)
      }
    }
    .padding(.horizontal, 12)
    .padding(.vertical, 8)
    .onChange(of: screen.draft.text) { _, new in
      let limit = ConversationScreen.maximumLength
      if new.count > limit { screen.draft.text = String(new.prefix(limit)) }
    }
    .onChange(of: picked) { _, item in
      guard let item else { return }
      picked = nil
      Task { await prepare { await .from(item, limits: screen.videoLimits) } }
    }
    .fullScreenCover(isPresented: $isTakingPhoto) {
      Camera(maximumVideoDuration: screen.videoLimits?.maximumDuration) { shot in
        isTakingPhoto = false
        guard let shot else { return }
        Task { await prepare { await .from(shot, limits: screen.videoLimits) } }
      }
      .ignoresSafeArea()
    }
  }

  @ViewBuilder private var mediaButtons: some View {
    if isPreparing {
      ProgressView()
        .frame(width: 44, height: 44)
        .accessibilityLabel("Préparation")
    } else {
      if UIImagePickerController.isSourceTypeAvailable(.camera) {
        Button(
          acceptsVideo ? "Prendre une photo ou une vidéo" : "Prendre une photo",
          systemImage: "camera"
        ) { isTakingPhoto = true }
        .labelStyle(.iconOnly)
        .tint(Color(.ink))
        .frame(minWidth: 44, minHeight: 44)
      }
      PhotosPicker(
        selection: $picked, matching: .media(withVideos: acceptsVideo),
        // Le fichier d'origine : le serveur convertit, l'iPhone n'a pas à le faire avant
        preferredItemEncoding: .current
      ) {
        Label(
          acceptsVideo ? "Choisir une photo ou une vidéo" : "Choisir une photo",
          systemImage: "photo"
        )
        .labelStyle(.iconOnly)
        .frame(minWidth: 44, minHeight: 44)
      }
      .tint(Color(.ink))
    }
  }

  private var isEmpty: Bool {
    screen.draft.attachment == nil
      && screen.draft.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
  }

  private var acceptsVideo: Bool { screen.videoLimits != nil }

  private func prepare(_ load: @MainActor () async -> PreparedMedia) async {
    isPreparing = true
    refusal = nil
    defer { isPreparing = false }
    switch await load() {
    case .ready(let attachment, let notice):
      screen.draft.attachment = attachment
      screen.draft.notice = notice
    case .refused(let reason): refusal = reason
    }
  }

  private func send() {
    refusal = nil
    Task { await screen.send() }
  }
}
