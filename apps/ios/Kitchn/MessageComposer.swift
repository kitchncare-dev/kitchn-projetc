import KitchnCore
import PhotosUI
import SwiftUI

/// Saisie d'un message : un texte, une photo ou une vidéo, ou les deux.
struct MessageComposer: View {
  let screen: ConversationScreen
  @State private var text = ""
  @State private var attachment: Attachment?
  @State private var picked: PhotosPickerItem?
  @State private var isPreparing = false
  @State private var isTakingPhoto = false
  /// Média refusé avant l'envoi : la raison
  @State private var refusal: String?
  /// Vidéo raccourcie : ce qui en sera envoyé
  @State private var notice: String?

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      if let refusal { FormError(message: refusal) }
      if let attachment {
        HStack {
          AttachmentThumbnail(attachment: attachment, side: 56)
          Button("Retirer", systemImage: "xmark") {
            self.attachment = nil
            notice = nil
          }
          .labelStyle(.iconOnly)
          .tint(Color(.ink))
          .frame(minWidth: 44, minHeight: 44)
        }
        if let notice { ShorteningNotice(text: notice) }
      }
      HStack(alignment: .bottom, spacing: 4) {
        mediaButtons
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
    attachment == nil && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
  }

  private var acceptsVideo: Bool { screen.videoLimits != nil }

  private func prepare(_ load: @MainActor () async -> PreparedMedia) async {
    isPreparing = true
    refusal = nil
    defer { isPreparing = false }
    switch await load() {
    case .ready(let attachment, let notice):
      self.attachment = attachment
      self.notice = notice
    case .refused(let reason): refusal = reason
    }
  }

  private func send() {
    let (text, attachment) = (self.text, self.attachment)
    self.text = ""
    self.attachment = nil
    refusal = nil
    notice = nil
    Task { await screen.send(text: text, attachment: attachment) }
  }
}
